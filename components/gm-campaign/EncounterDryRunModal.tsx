"use client";
import { UnseenPresenceBadge } from "@/components/arena/UnseenPresenceBadge";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArenaBoard3D, type ArenaBoardHandle } from "@/components/ArenaBoard3D";
import {
  useDynamicMusic,
  useRegisterMusicSurface,
} from "@/components/audio/DynamicMusicProvider";
import { MusicMixerControl } from "@/components/audio/MusicMixerControl";
import { filterPublicMusicCombatants, resolveCombatMusicTrack } from "@/lib/audio/music-context-map";
import { ActionBar } from "@/components/arena/ActionBar";
import { useScopedFallImpactPreview } from "@/components/arena/useScopedFallImpactPreview";
import { AooPrompt } from "@/components/arena/AooPrompt";
import { InteractiveRollPrompt } from "@/components/arena/InteractiveRollPrompt";
import { expirePendingRolls } from "@/lib/rules/combat/engine";
import { ClimbPrompt } from "@/components/arena/ClimbPrompt";
import { CombatLogBody } from "@/components/arena/CombatLog";
import { DiceResultCard, DiceResultLine } from "@/components/arena/DiceResultCard";
import { TurnBanner } from "@/components/arena/TurnBanner";
import { useCombatPresentation } from "@/components/arena/useCombatPresentation";
import { usePhone } from "@/components/arena/usePhone";
import { useTacticalControls } from "@/components/arena/useTacticalControls";
import {
  FlightControls,
  StackedColumnPicker,
  getFlightStallWarning,
} from "@/components/arena/FlightControls";
import { getRace } from "@/lib/data/srd/races";
import {
  advanceDryRunAiUntilControlledTurn,
  executeDryRunAction,
  executeDryRunAiStep,
  executeDryRunArtifactCast,
  getDryRunUnitControl,
  projectDryRunView,
  resetDryRunFogMemory,
  resetDryRunSession,
  setDryRunControlPreset,
  setDryRunUnitControl,
  setDryRunVisionConfig,
  toggleDryRunHeroLight,
  type DryRunHeroLightItemId,
  type DryRunSessionState,
} from "@/lib/game/gm-campaign/dry-run";
import type {
  CombatAction,
  CombatantArtifactPowerSnapshot,
} from "@/lib/rules/types";
import { ArtifactPowerModal } from "./ArtifactPowerModal";
import {
  feetToMetersLabel,
  resolveVisionProfile,
  type AmbientLightLevel,
  type FogVisionMode,
} from "@/lib/rules/vision";

interface EncounterDryRunModalProps {
  state: DryRunSessionState;
  onChangeState: (next: DryRunSessionState) => void;
  onClose: () => void;
}

const HERO_LIGHT_ITEMS: ReadonlyArray<{ id: DryRunHeroLightItemId; label: string }> = [
  { id: "torch", label: "Tocha (6m / 12m)" },
  { id: "lantern-hooded", label: "Lanterna coberta (9m / 18m)" },
  { id: "lantern-bullseye", label: "Lanterna furta-fogo (cone 18m)" },
  { id: "sunrod", label: "Pedra solar (9m / 18m)" },
];

const AMBIENT_LABELS: Record<AmbientLightLevel, string> = {
  bright: "Luz clara",
  dim: "Penumbra",
  darkness: "Escuridão",
};

const FOG_MODE_LABELS: Record<FogVisionMode, string> = {
  off: "Desligado",
  party: "Compartilhada",
  individual: "Individual",
};

function describeRaceSense(raceId?: string): string {
  const profile = resolveVisionProfile({ raceId });
  let raceName = "Herói";
  if (raceId) {
    try {
      raceName = getRace(raceId).name;
    } catch {
      raceName = raceId;
    }
  }
  if (profile.darkvisionFeet > 0) {
    return `${raceName} · Escuro ${feetToMetersLabel(profile.darkvisionFeet)}`;
  }
  if (profile.lowLightMultiplier > 1) {
    return `${raceName} · Penumbra ×${profile.lowLightMultiplier}`;
  }
  return raceName;
}

export function EncounterDryRunModal({
  state,
  onChangeState,
  onClose,
}: EncounterDryRunModalProps) {
  const boardRef = useRef<ArenaBoardHandle | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const phone = usePhone();
  const [presentationEpoch, setPresentationEpoch] = useState(0);
  const [hoverId, setHoverId] = useState<string | undefined>(undefined);
  const [sideTab, setSideTab] = useState<"actions" | "initiative" | "log">("actions");
  const [actionError, setActionError] = useState<string | null>(null);
  const [dryRunArtifactPower, setDryRunArtifactPower] =
    useState<CombatantArtifactPowerSnapshot | null>(null);

  const projected = useMemo(() => projectDryRunView(state), [state]);
  const presentation = useCombatPresentation({
    combat: projected.combat,
    phone,
    skipInitialPlayback: true,
    presentationEpoch,
    boardRef,
    stageRef,
  });
  const visionState = state.run.vision;
  const campaignDefaultFog: FogVisionMode =
    state.campaignSettings.fogOfWarDefaultMode ?? "off";
  const fogEnabled = Boolean(visionState?.enabled && visionState.mode !== "off");
  const fogMode: FogVisionMode = visionState?.mode ?? "off";
  const ambientLight: AmbientLightLevel =
    visionState?.ambientLight ?? state.run.customVisual?.ambientLight ?? "bright";

  // Ensaio 3D (dry-run) usa trilha 100% isolada da sessão real e sem controle global GM
  const { duck: duckMusic } = useDynamicMusic();
  const desiredDryRunTrack = useMemo(
    () =>
      resolveCombatMusicTrack({
        inCombat: projected.combat.status === "active",
        combatStatus: projected.combat.status,
        scenePreset: state.run.scenePreset,
        map: projected.combat.map,
        ambientLight,
        floorStyle: state.run.customVisual?.floorStyle ?? null,
        publicTitle: state.run.title,
        restrictedVisibility: true,
        visibleCombatants: filterPublicMusicCombatants(projected.combat.combatants, "party", projected.rawVision,
          new Set([...projected.hiddenIds, ...(state.run.hiddenUnits?.map(unit => unit.unitId) ?? [])]), state.run.vision?.stealthedUnits),
      }),
    [
      projected.combat.status,
      projected.combat.map,
      projected.combat.combatants,
      projected.rawVision,
      projected.hiddenIds,
      state.run.hiddenUnits,
      state.run.vision?.stealthedUnits,
      state.run.scenePreset,
      state.run.customVisual?.floorStyle,
      state.run.title,
      ambientLight,
    ],
  );
  useRegisterMusicSurface({
    realmKey: `gm-dry-run:${state.run.revisionId}`,
    realmKind: "dry-run",
    desiredTrackId: desiredDryRunTrack,
    globalMutedByGm: false,
    canControlSessionMute: false,
  });

  const lastDryRunFxRef = useRef<unknown>(null);
  useEffect(() => {
    const firstFx = presentation.view.fx[0];
    if (!firstFx || lastDryRunFxRef.current === firstFx) return;
    lastDryRunFxRef.current = firstFx;
    duckMusic(0.62, 950);
  }, [presentation.view.fx, duckMusic]);

  const pendingAoo = state.run.combat.pendingAoo;
  const ownPlayTurn = state.mode === "play" && projected.isControlledTurn && !pendingAoo;

  const fallImpactScope = useScopedFallImpactPreview(
    JSON.stringify([state.run.revisionId, state.mode, state.viewRole, state.viewAsHeroId,
      state.controlledHeroId, projected.activeActor?.id, projected.combat.round,
      projected.combat.turnIndex, presentationEpoch]),
    projected.combat.fallImpactEnabled === true && ownPlayTurn &&
      projected.activeActorVisibleToViewer && !presentation.presenting,
  );

  const applyPlayerAction = useCallback(
    (action: CombatAction) => {
      setActionError(null);
      try {
        const result = executeDryRunAction(state, action);
        onChangeState(result.state);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Ação recusada pelo motor.");
      }
    },
    [state, onChangeState],
  );

  const tactical = useTacticalControls({
    combat: projected.combat,
    actor: projected.activeActorVisibleToViewer ? projected.activeActor : null,
    legal: state.mode === "play" ? projected.legalActions : [],
    ownTurn: ownPlayTurn,
    canActNow: ownPlayTurn,
    busy: false,
    presenting: presentation.presenting,
    phone,
    hasPendingAoo: Boolean(pendingAoo),
    canReactAoo: projected.canResolvePendingAoo,
    waitingHint:
      state.mode === "ai"
        ? "Modo Simulação IA · use os botões no painel lateral"
        : projected.activeActorVisibleToViewer
          ? `Turno de ${projected.activeActor?.name ?? "outro combatente"}`
          : "Inimigo fora de visão",
    onAction: applyPlayerAction,
  });

  const displayCombat = useMemo(() => {
    if (tactical.previewFacing === null || !projected.activeActor) {
      return presentation.displayCombat;
    }
    return {
      ...presentation.displayCombat,
      combatants: presentation.displayCombat.combatants.map((c) =>
        c.id === projected.activeActor!.id ? { ...c, facing: tactical.previewFacing! } : c,
      ),
    };
  }, [presentation.displayCombat, tactical.previewFacing, projected.activeActor]);

  function applyAiStep(singleAction: boolean) {
    setActionError(null);
    const result = executeDryRunAiStep(state, { singleAction });
    onChangeState(result.state);
  }

  function applyAdvanceAiToHero() {
    setActionError(null);
    const result = advanceDryRunAiUntilControlledTurn(state);
    onChangeState(result.state);
  }

  const eligibleDryRunArtifacts = useMemo(() => {
    if (!projected.activeActor || !ownPlayTurn) return [];
    return (projected.activeActor.artifactPowers ?? []).filter(
      (p) =>
        p.kind === "substitute-prepared-spell" &&
        (!p.requireIdentified || p.identified) &&
        (!p.requireEquipped || p.equipState === "equipped") &&
        (p.remainingUses === null || p.remainingUses > 0),
    );
  }, [projected.activeActor, ownPlayTurn]);

  const dryRunArtifactSlot =
    eligibleDryRunArtifacts.length > 0 ? (
      <>
        {eligibleDryRunArtifacts.map((p) => (
          <button
            key={`${p.instanceId}:${p.powerId}`}
            type="button"
            disabled={presentation.presenting}
            onClick={() => setDryRunArtifactPower(p)}
            className="shrink-0 rounded-xl border border-[#d4a054]/60 bg-[#321f12] px-3 py-1.5 text-xs font-semibold text-[#f0c36a] shadow-lg hover:bg-[#3f2716] disabled:opacity-50"
          >
            ✦ {p.powerName}
            {p.remainingUses !== null ? ` (${p.remainingUses}/${p.maxUses ?? "?"})` : ""}
          </button>
        ))}
      </>
    ) : null;

  const dryRunBannerText =
    state.mode === "play" && !projected.canResolvePendingAoo && state.viewRole !== "player"
      ? projected.activeActorVisibleToViewer && projected.activeActor
        ? ownPlayTurn
          ? `Sua vez — ${projected.activeActor.name}`
          : `Vez de ${projected.activeActor.name}`
        : "Inimigo fora de visão"
      : "";

  const controlledHero = projected.partyCombatants.find(
    (h) => h.id === state.controlledHeroId,
  );
  const activeHeroForLight =
    state.mode === "play"
      ? (projected.activeActor && projected.controllableActorIds.has(projected.activeActor.id)
          ? projected.activeActor.id
          : state.controlledHeroId)
      : state.viewAsHeroId;
  const activeHeroBuild = activeHeroForLight
    ? state.partyBuilds.find((b) => b.id === activeHeroForLight)
    : null;
  const heroLightItems = activeHeroBuild?.bag
    ? HERO_LIGHT_ITEMS.filter((item) => activeHeroBuild.bag?.includes(item.id))
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Ensaio 3D: ${state.run.title}`}
    >
      <div className="flex h-[94dvh] w-full max-w-[1440px] flex-col overflow-hidden rounded-2xl border border-[#d4a054]/60 bg-[#140f0c] text-[#f3e6d0] shadow-2xl">
        {/* Cabeçalho principal */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#3a2a1c] bg-[#1e1510] px-4 py-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-amber-500/80 bg-amber-950/75 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                SIMULAÇÃO
              </span>
              <h3 className="truncate text-sm font-semibold text-[#f0c36a]">
                Ensaio (Dry-run) · {state.run.title}
              </h3>
              <span className="rounded-full border border-emerald-700/60 bg-emerald-950/50 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                Snapshots descartáveis · sem salvar na campanha
              </span>
              {state.run.customVisual && (
                <span className="rounded-full border border-[#d4a054]/40 bg-[#2a1d14] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                  Mapa próprio ({state.run.combat.map.width}×{state.run.combat.map.height} ·{" "}
                  {state.run.customVisual.props.length} props)
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#b9a48a]">
              {state.simulatedParty
                ? "Grupo sintético (sem jogadores vinculados). Retornar à campanha não aplica nenhum resultado."
                : "Snapshots descartáveis do elenco/grupo. Dano, gastos, XP e saque nunca alteram as fichas oficiais."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {/* Alternância Simular IA / Jogar ensaio */}
            <div
              className="inline-flex rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-0.5"
              role="group"
              aria-label="Modo do ensaio"
            >
              <button
                type="button"
                onClick={() => {
                  setActionError(null);
                  onChangeState({ ...state, mode: "ai" });
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  state.mode === "ai"
                    ? "bg-[#3a2a1c] text-[#f0c36a]"
                    : "text-[#b9a48a] hover:text-[#f3e6d0]"
                }`}
              >
                Simular IA
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionError(null);
                  onChangeState({ ...state, mode: "play" });
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  state.mode === "play"
                    ? "bg-[#c45c26] text-white"
                    : "text-[#b9a48a] hover:text-[#f3e6d0]"
                }`}
              >
                Jogar ensaio
              </button>
            </div>

            {/* Alternância Visão Mestre / Como jogador */}
            <div
              className="inline-flex rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-0.5"
              role="group"
              aria-label="Perspectiva do ensaio"
            >
              <button
                type="button"
                onClick={() => {
                  if (state.viewRole !== "gm") setPresentationEpoch((n) => n + 1);
                  onChangeState({ ...state, viewRole: "gm" });
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  state.viewRole === "gm"
                    ? "bg-[#3a2a1c] text-[#f0c36a]"
                    : "text-[#b9a48a] hover:text-[#f3e6d0]"
                }`}
              >
                Visão Mestre
              </button>
              <button
                type="button"
                onClick={() => {
                  if (state.viewRole !== "player") setPresentationEpoch((n) => n + 1);
                  onChangeState({ ...state, viewRole: "player" });
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  state.viewRole === "player"
                    ? "bg-sky-700 text-white"
                    : "text-[#b9a48a] hover:text-[#f3e6d0]"
                }`}
              >
                Como jogador
              </button>
            </div>

            <MusicMixerControl variant="modal" />
            <button
              type="button"
              onClick={() => presentation.setMuted(!presentation.muted)}
              aria-pressed={presentation.muted}
              className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#b9a48a] hover:text-[#f3e6d0]"
            >
              {presentation.muted ? "Mudo" : "Som"}
            </button>
            <button
              type="button"
              onClick={() => boardRef.current?.resetCamera()}
              className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#b9a48a] hover:text-[#f3e6d0]"
            >
              Câmera
            </button>
            <button
              type="button"
              onClick={() => {
                setPresentationEpoch((n) => n + 1);
                setActionError(null);
                onChangeState(resetDryRunSession(state));
              }}
              className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#e6d7be] hover:border-[#d4a054]"
            >
              Resetar ensaio
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#3a2a1c] bg-[#2a1d14] px-2.5 py-1 text-[11px] text-[#f3e6d0] hover:bg-[#3a2a1c]"
            >
              Sair
            </button>
          </div>
        </header>

        {/* Barra secundária: Cloud of War, iluminação e seleção de herói (local-only) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#3a2a1c] bg-[#18110d] px-4 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#d4a054]">Cloud of War:</span>
            <button
              type="button"
              onClick={() =>
                onChangeState(
                  setDryRunVisionConfig(state, {
                    enabled: !fogEnabled,
                    mode: !fogEnabled
                      ? campaignDefaultFog !== "off"
                        ? campaignDefaultFog
                        : "individual"
                      : "off",
                  }),
                )
              }
              className={`rounded-md border px-2 py-0.5 font-medium ${
                fogEnabled
                  ? "border-sky-500/70 bg-sky-950/60 text-sky-200"
                  : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
              }`}
            >
              {fogEnabled
                ? `Ativo (${FOG_MODE_LABELS[fogMode]})`
                : campaignDefaultFog === "off"
                  ? "Desligado na campanha · Testar Fog no ensaio"
                  : "Desligado (local)"}
            </button>

            {fogEnabled && (
              <>
                <div className="inline-flex rounded border border-[#3a2a1c] bg-[#140f0c] p-0.5">
                  {(["individual", "party"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        onChangeState(setDryRunVisionConfig(state, { enabled: true, mode: m }))
                      }
                      className={`rounded px-2 py-0.5 ${
                        fogMode === m
                          ? "bg-sky-700 text-white"
                          : "text-[#b9a48a] hover:text-white"
                      }`}
                    >
                      {m === "individual" ? "Individual" : "Compartilhada"}
                    </button>
                  ))}
                </div>
                {state.viewRole === "gm" && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeState({ ...state, gmFogContour: !state.gmFogContour })
                    }
                    className={`rounded border px-2 py-0.5 ${
                      state.gmFogContour
                        ? "border-[#5d7ba3]/70 bg-[#141d29] text-[#b8d2f4]"
                        : "border-[#3a2a1c] text-[#8f7b65]"
                    }`}
                  >
                    {state.gmFogContour ? "Contorno GM: ligado" : "GM Livre (sem contorno)"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onChangeState(resetDryRunFogMemory(state))}
                  className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-white"
                >
                  Limpar memória fog
                </button>
              </>
            )}

            <span className="ml-1 text-[#8f7b65]">Luz ambiente:</span>
            <div className="inline-flex rounded border border-[#3a2a1c] bg-[#140f0c] p-0.5">
              {(["bright", "dim", "darkness"] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() =>
                    onChangeState(setDryRunVisionConfig(state, { ambientLight: lvl }))
                  }
                  className={`rounded px-2 py-0.5 ${
                    ambientLight === lvl
                      ? "bg-[#3a2a1c] text-[#f0c36a]"
                      : "text-[#8f7b65] hover:text-[#f3e6d0]"
                  }`}
                >
                  {AMBIENT_LABELS[lvl]}
                </button>
              ))}
            </div>

            {state.localFogOverridden && (
              <span className="text-[10px] text-amber-300/90">
                (ajuste apenas deste ensaio)
              </span>
            )}
          </div>

          {projected.hasDecorativeLightProps && (
            <span className="text-[10px] text-amber-300/85">
              Velas/estante do mapa são decorativas (luz dinâmica segue apenas fontes/tochas/magias válidas).
            </span>
          )}
        </div>

        {/* Corpo: Mesa 3D + Painel lateral */}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
          {/* Tabuleiro 3D */}
          <div
            ref={stageRef}
            className="relative min-h-[340px] min-w-0 flex-1 overflow-clip"
          >
            <ArenaBoard3D
              ref={boardRef}
              combat={displayCombat}
              flankingGmView={state.viewRole === "gm"}
              scenePreset={projected.scenePreset}
              customVisual={projected.customVisual}
              vision={projected.vision}
              showEnemyHpNumbers={projected.showEnemyHpNumbers}
              resetEpoch={presentationEpoch}
              currentId={projected.activeActor?.id}
              selectedId={
                state.viewRole === "player"
                  ? (state.viewAsHeroId ?? projected.activeActor?.id)
                  : (state.mode === "play"
                      ? (state.controlledHeroId ?? projected.activeActor?.id)
                      : projected.activeActor?.id)
              }
              highlights={tactical.highlights}
              pathPreview={tactical.boardPathPreview}
              fallImpactPreview={fallImpactScope.fallImpactPreview}
              hoverId={hoverId}
              canDragCurrent={
                ownPlayTurn &&
                !presentation.presenting &&
                (tactical.effectiveMode === "move" || tactical.effectiveMode === "step")
              }
              fx={presentation.view.fx}
              dice={presentation.boardDice}
              holdFalls={presentation.holdFalls}
              onSquare={(pos) => {
                tactical.handleSquare(pos);
              }}
              onHoverSquare={tactical.setHoveredSquare}
              onToken={(id) => {
                tactical.handleToken(id);
              }}
              onDrop={(pos) => tactical.tryMove(pos)}
              onAnimatingChange={presentation.setAnimating}
              onFxImpact={presentation.applyFxImpact}
              onFxDone={presentation.consumeFx}
              onDiceSettled={presentation.notifySettled}
            />
            {!phone && (
              <DiceResultCard
                batch={presentation.view.batch}
                stages={presentation.view.visibleStages}
                zone={presentation.zone}
                fading={presentation.view.fading}
              />
            )}
            {state.mode === "play" && !phone && (
              <ActionBar
                key={projected.combat.fallImpactEnabled === true ? fallImpactScope.actionBarKey : undefined}
                actor={state.mode==="play"&&projected.activeActor&&projected.controllableActorIds.has(projected.activeActor.id)?projected.activeActor:null}
                fallImpactMap={projected.combat.fallImpactEnabled === true ? projected.combat.map : undefined}
                onFallImpactPreview={fallImpactScope.onFallImpactPreview}
                mode={tactical.effectiveMode}
                spellId={tactical.effectiveSpellId}
                spellEntryId={tactical.effectiveSpellEntryId}
                spellCastOptions={tactical.spellCastOptions}
                onSpellCastOptions={tactical.setSpellCastOptions}
                legal={projected.legalActions}
                hint={tactical.turnHint}
                disabled={!ownPlayTurn || presentation.presenting}
                hotkeysEnabled={!dryRunArtifactPower}
                phone={false}
                targets={tactical.targets}
                accessibleTargets={!presentation.presenting}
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
                massCastSelection={tactical.massCastSelection}
                massCastCombat={projected.combat}
                onSpell={tactical.handleSpellSelect}
                onAction={applyPlayerAction}
                onPreviewFacing={tactical.setPreviewFacing}
                movePreview={tactical.movePreview}
                canFlyMode={tactical.canFlyMode}
                flightPreview={tactical.flightPreview}
                flightStallWarning={
                  projected.activeActor
                    ? getFlightStallWarning(projected.combat, projected.activeActor)
                    : null
                }
                flightSlot={
                  projected.activeActor &&
                  (tactical.flightSummary || tactical.stackedColumnEntries.length > 1) ? (
                    <div className="flex w-full max-w-full min-w-0 flex-col items-center gap-1.5">
                      {tactical.stackedColumnEntries.length > 1 && (
                        <StackedColumnPicker
                          entries={tactical.stackedColumnEntries}
                          mode={tactical.effectiveMode}
                          onSelect={tactical.handleToken}
                          onClose={tactical.clearStackedColumn}
                        />
                      )}
                      {tactical.flightSummary && (
                        <FlightControls
                          combat={projected.combat}
                          actor={projected.activeActor}
                          legal={projected.legalActions}
                          mode={tactical.effectiveMode}
                          targetElevationFeet={tactical.targetFlightElevationFeet}
                          disabled={!ownPlayTurn || presentation.presenting}
                          feedback={tactical.flightFeedback}
                          onMode={tactical.setMode}
                          onTargetElevationChange={tactical.setTargetFlightElevationFeet}
                          onFlyAction={(action) => {
                            tactical.setFlightFeedback(null);
                            applyPlayerAction(action);
                          }}
                          onFeedback={tactical.setFlightFeedback}
                        />
                      )}
                    </div>
                  ) : undefined
                }
                extraContextSlot={dryRunArtifactSlot}
              />
            )}
            {dryRunBannerText && <TurnBanner text={dryRunBannerText} />}
            {projected.activeActor &&
              tactical.activeClimbEdgeId &&
              ownPlayTurn &&
              !presentation.presenting && (
                <ClimbPrompt
                  actor={projected.activeActor}
                  combat={projected.combat}
                  groups={tactical.climbGroups}
                  selectedEdgeId={tactical.activeClimbEdgeId}
                  phone={phone}
                  onSelectEdge={tactical.setClimbPromptEdgeId}
                  onConfirm={(climbAction) => {
                    tactical.setClimbPromptEdgeId(null);
                    applyPlayerAction(climbAction);
                  }}
                  onCancel={() => tactical.setClimbPromptEdgeId(null)}
                />
              )}
            {phone &&
              presentation.view.batch &&
              presentation.view.visibleStages.length > 0 && (
                <div className="pointer-events-none absolute inset-x-2 bottom-2 z-30 rounded-xl border border-[#d4a054]/40 bg-[#1a120e]/92 px-3 py-1.5 shadow-xl backdrop-blur-sm">
                  <DiceResultLine batch={presentation.view.batch} stages={presentation.view.visibleStages} />
                </div>
              )}

            {/* Barra flutuante de seleção de olhos do herói quando "Como jogador" */}
            {state.viewRole === "player" && projected.partyCombatants.length > 0 && (
              <div className="absolute left-3 top-3 z-20 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-1.5 rounded-xl border border-sky-500/60 bg-[#101824]/92 px-3 py-1.5 text-[11px] text-sky-100 shadow-lg backdrop-blur-sm">
                <span className="font-semibold text-sky-300">
                  {fogMode === "individual" ? "Olhos de:" : "Visão do grupo · Foco:"}
                </span>
                {projected.partyCombatants.map((hero) => {
                  const active = state.viewAsHeroId === hero.id;
                  return (
                    <button
                      key={hero.id}
                      type="button"
                      onClick={() => {
                        if (state.viewAsHeroId !== hero.id) setPresentationEpoch((n) => n + 1);
                        onChangeState({
                          ...state,
                          viewAsHeroId: hero.id,
                          ...(state.mode === "play" ? { controlledHeroId: hero.id } : {}),
                        });
                      }}
                      className={`rounded-md px-2 py-0.5 text-[11px] ${
                        active
                          ? "bg-sky-600 font-semibold text-white"
                          : "bg-sky-950/70 text-sky-200 hover:bg-sky-800/70"
                      }`}
                    >
                      {hero.name} ({describeRaceSense(hero.raceId)})
                    </button>
                  );
                })}
                {projected.rawVision?.enabled &&
                  projected.rawVision.observerSummary.badges.length > 0 && (
                    <span className="ml-1 rounded-full bg-sky-950/90 px-2 py-0.5 text-[10px] text-sky-200">
                      {projected.rawVision.observerSummary.badges.join(" · ")}
                    </span>
                  )}
                <UnseenPresenceBadge vision={projected.rawVision} />
              </div>
            )}

            {/* Prompt de Rolagens Interativas no Dry-Run */}
            {state.run.combat.interactiveRolls?.enabled && (
              <InteractiveRollPrompt
                interactiveRolls={state.run.combat.interactiveRolls}
                canResolveRequest={(req) => req.authorizedController !== "ai"}
                onResolveRoll={(req) =>
                  applyPlayerAction({
                    type: "resolve-roll",
                    actorId: req.actorId,
                    rollRequestId: req.id,
                    expectedRollVersion: req.version,
                  })
                }
                onResolveBatch={(reqs) =>
                  applyPlayerAction({
                    type: "resolve-rolls-batch",
                    actorId: reqs[0]!.actorId,
                    rollRequestIds: reqs.map((r) => r.id),
                  })
                }
                onTimeoutCheck={() => {
                  const exp = expirePendingRolls(state.run.combat, Date.now(), { aooMode: "prompt" });
                  if (exp.changed) {
                    onChangeState({
                      ...state,
                      run: { ...state.run, combat: exp.combat },
                    });
                  }
                }}
                phone={phone}
              />
            )}

            {/* Prompt de Ataque de Oportunidade no modo jogável (sem recusa automática) */}
            {projected.canResolvePendingAoo && pendingAoo && !presentation.presenting && (
              <AooPrompt
                reactorName={
                  state.run.combat.combatants.find((c) => c.id === pendingAoo.reactorId)?.name ??
                  "Defensor"
                }
                moverName={
                  state.run.combat.combatants.find((c) => c.id === pendingAoo.moverId)?.name ??
                  "oponente"
                }
                leftMs={null}
                reason={pendingAoo.reason}
                onAttack={() =>
                  applyPlayerAction({
                    type: "aoo",
                    actorId: pendingAoo.reactorId,
                    targetId: pendingAoo.moverId,
                  })
                }
                onDecline={() =>
                  applyPlayerAction({ type: "decline-aoo", actorId: pendingAoo.reactorId })
                }
              />
            )}

            {/* Aviso/erro flutuante */}
            {(actionError || state.lastNotice) && (
              <div
                className={`absolute inset-x-3 z-20 mx-auto flex max-w-lg items-center justify-between gap-2 rounded-xl border border-[#d4a054]/50 bg-[#1a120e]/95 px-3 py-2 text-xs shadow-xl ${
                  state.mode === "play" && !phone ? "bottom-24" : "bottom-3"
                }`}
              >
                <span className={actionError ? "text-red-300" : "text-[#f0c36a]"}>
                  {actionError ?? state.lastNotice}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    onChangeState({ ...state, lastNotice: null });
                  }}
                  className="text-[#8f7b65] hover:text-white"
                >
                  ✕
                </button>
              </div>
            )}

            <p className="pointer-events-none absolute bottom-2 right-3 z-10 hidden rounded-full bg-[#1a120e]/80 px-2.5 py-1 text-[10px] text-[#e6d7be] sm:block">
              Arraste: girar · Botão dir.: deslocar · Roda: zoom
            </p>
          </div>

          {/* Painel lateral (Controles de ensaio, Iniciativa, Log) */}
          <aside className="flex h-[42dvh] w-full shrink-0 flex-col border-t border-[#3a2a1c] bg-[#1a120e] lg:h-auto lg:w-[360px] lg:border-l lg:border-t-0">
            <div className="flex shrink-0 border-b border-[#3a2a1c] bg-[#221812] p-1.5 text-xs">
              {(
                [
                  ["actions", state.mode === "play" ? "Jogar" : "Simulação"],
                  ["initiative", "Iniciativa"],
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

            <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs">
              {sideTab === "actions" && (
                <div className="space-y-3">
                  {/* Card de rodada e turno atual */}
                  <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#221812] p-3">
                    <div className="flex items-center justify-between text-[11px] text-[#8f7b65]">
                      <span>Rodada {state.run.combat.round}</span>
                      <span>
                        {state.viewRole === "player" ? "Vista: Jogador" : "Vista: Mestre"}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[#f0c36a]">
                      Vez de:{" "}
                      {projected.activeActorVisibleToViewer && projected.activeActor
                        ? projected.activeActor.name
                        : "Inimigo fora de visão"}
                    </p>
                  </div>

                  {/* Modo Simular IA */}
                  {state.mode === "ai" && (
                    <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3">
                      <p className="text-[11px] text-[#b9a48a]">
                        Simule passo a passo pela IA (memória de Cloud of War atualizada após cada ação/turno).
                      </p>
                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => applyAiStep(true)}
                          className="w-full rounded-lg bg-[#3a2a1c] px-3 py-2 text-xs font-medium text-[#f3e6d0] hover:bg-[#4e3824]"
                        >
                          Simular 1 ação (IA)
                        </button>
                        <button
                          type="button"
                          onClick={() => applyAiStep(false)}
                          className="w-full rounded-lg bg-[#c45c26] px-3 py-2 text-xs font-semibold text-white hover:bg-[#d9692f]"
                        >
                          Simular turno atual (IA)
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Modo Jogar ensaio (Fatia 2) */}
                  {state.mode === "play" && (
                    <>
                      <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3">
                        <label className="flex flex-col gap-1 text-[11px] text-[#b9a48a]">
                          Assumir herói:
                          <select
                            value={state.controlledHeroId ?? ""}
                            onChange={(e) => {
                              const nextId = e.target.value || null;
                              onChangeState({
                                ...state,
                                controlledHeroId: nextId,
                                ...(state.viewRole === "player" && nextId
                                  ? { viewAsHeroId: nextId }
                                  : {}),
                              });
                            }}
                            className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                          >
                            {projected.partyCombatants.map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.name} ({h.hp}/{h.maxHp} PV · {describeRaceSense(h.raceId)})
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="space-y-1.5 border-t border-[#3a2a1c] pt-2 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#8f7b65]">Controle dos snapshots:</span>
                            <span className="text-[10px] text-[#b9a48a]">
                              ({projected.controllableActorIds.size} manual)
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onChangeState(setDryRunControlPreset(state, "single_hero"))
                              }
                              className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[10px] text-[#e6d7be] hover:border-[#d4a054]"
                            >
                              1 Herói manual
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onChangeState(setDryRunControlPreset(state, "all_heroes"))
                              }
                              className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[10px] text-[#e6d7be] hover:border-[#d4a054]"
                            >
                              Todos heróis
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onChangeState(setDryRunControlPreset(state, "all_units"))
                              }
                              className="rounded border border-amber-700/60 bg-amber-950/35 px-2 py-1 text-[10px] font-medium text-amber-200 hover:border-amber-500"
                            >
                              Heróis + Monstros
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onChangeState(setDryRunControlPreset(state, "all_ai"))
                              }
                              className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[10px] text-[#b9a48a] hover:border-sky-600"
                            >
                              Tudo IA
                            </button>
                          </div>
                          <p className="text-[10px] text-[#8f7b65]">
                            Ajuste cada herói ou monstro individualmente na aba Iniciativa.
                          </p>
                        </div>
                      </div>

                      {projected.isControlledTurn ? (
                        <div className="space-y-2.5">
                          <div className="rounded-xl border border-emerald-700/50 bg-emerald-950/30 px-3 py-2 text-[11px] text-emerald-200">
                            Sua vez ({projected.activeActor?.name ?? controlledHero?.name})! Use a
                            barra tática no tabuleiro (Mover, Passo 1,5 m, Atacar, Magia, Táticas,
                            Itens, Trocar arma, Girar) ou clique/arraste no mapa 3D.
                          </div>

                          {phone && (
                            <ActionBar
                              key={projected.combat.fallImpactEnabled === true ? fallImpactScope.actionBarKey : undefined}
                              actor={state.mode==="play"&&projected.activeActor&&projected.controllableActorIds.has(projected.activeActor.id)?projected.activeActor:null}
                              fallImpactMap={projected.combat.fallImpactEnabled === true ? projected.combat.map : undefined}
                              onFallImpactPreview={fallImpactScope.onFallImpactPreview}
                              mode={tactical.effectiveMode}
                              spellId={tactical.effectiveSpellId}
                              spellEntryId={tactical.effectiveSpellEntryId}
                              spellCastOptions={tactical.spellCastOptions}
                              onSpellCastOptions={tactical.setSpellCastOptions}
                              legal={projected.legalActions}
                              hint={tactical.turnHint}
                              disabled={!ownPlayTurn || presentation.presenting}
                              hotkeysEnabled={!dryRunArtifactPower}
                              phone
                              targets={tactical.targets}
                              combatantNames={tactical.combatantNames}
                              attackChoice={tactical.activeAttackChoice}
                              naturalManeuver={tactical.naturalManeuver}
                              damageMode={tactical.activeDamageMode}
                              defensiveCast={tactical.activeDefensiveCast}
                              climbLabel={tactical.climbButtonLabel}
                              onOpenClimb={
                                tactical.climbGroups.length > 0
                                  ? () =>
                                      tactical.setClimbPromptEdgeId(tactical.climbGroups[0]!.edgeId)
                                  : undefined
                              }
                              onTarget={tactical.handleToken}
                              onMode={tactical.setMode}
                              onAttackChoice={tactical.setAttackChoice}
                              fleshrakerPrompt={tactical.fleshrakerPrompt}
                              onFleshrakerChoice={tactical.onFleshrakerChoice}
                              onDamageMode={tactical.setDamageMode}
                              onDefensiveCast={tactical.setDefensiveCast}
                              massCastSelection={tactical.massCastSelection}
                              massCastCombat={projected.combat}
                              onSpell={tactical.handleSpellSelect}
                              onAction={applyPlayerAction}
                              onPreviewFacing={tactical.setPreviewFacing}
                              movePreview={tactical.movePreview}
                              canFlyMode={tactical.canFlyMode}
                              flightPreview={tactical.flightPreview}
                              flightStallWarning={
                                projected.activeActor
                                  ? getFlightStallWarning(projected.combat, projected.activeActor)
                                  : null
                              }
                              flightSlot={
                                projected.activeActor &&
                                (tactical.flightSummary || tactical.stackedColumnEntries.length > 1) ? (
                                  <div className="flex w-full max-w-full min-w-0 flex-col items-center gap-1.5">
                                    {tactical.stackedColumnEntries.length > 1 && (
                                      <StackedColumnPicker
                                        entries={tactical.stackedColumnEntries}
                                        mode={tactical.effectiveMode}
                                        phone
                                        onSelect={tactical.handleToken}
                                        onClose={tactical.clearStackedColumn}
                                      />
                                    )}
                                    {tactical.flightSummary && (
                                      <FlightControls
                                        combat={projected.combat}
                                        actor={projected.activeActor}
                                        legal={projected.legalActions}
                                        mode={tactical.effectiveMode}
                                        targetElevationFeet={tactical.targetFlightElevationFeet}
                                        disabled={!ownPlayTurn || presentation.presenting}
                                        phone
                                        feedback={tactical.flightFeedback}
                                        onMode={tactical.setMode}
                                        onTargetElevationChange={tactical.setTargetFlightElevationFeet}
                                        onFlyAction={(action) => {
                                          tactical.setFlightFeedback(null);
                                          applyPlayerAction(action);
                                        }}
                                        onFeedback={tactical.setFlightFeedback}
                                      />
                                    )}
                                  </div>
                                ) : undefined
                              }
                              extraContextSlot={dryRunArtifactSlot}
                            />
                          )}

                          {/* Poderes de artefato no Ensaio (cópia isolada, não consome instância real) */}
                          {eligibleDryRunArtifacts.length > 0 && (
                            <div className="space-y-1.5 rounded-xl border border-[#d4a054]/50 bg-[#23170f] p-2.5">
                              <p className="text-[11px] font-semibold text-[#f0c36a]">
                                Artefatos (ensaio isolado)
                              </p>
                              {eligibleDryRunArtifacts.map((p) => (
                                <button
                                  key={`${p.instanceId}:${p.powerId}`}
                                  type="button"
                                  onClick={() => setDryRunArtifactPower(p)}
                                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#d4a054]/60 bg-[#321f12] px-3 py-2 text-left text-xs font-semibold text-[#f0c36a]"
                                >
                                  <span className="truncate">
                                    ✦ {p.powerName} ({p.artifactName})
                                  </span>
                                  <span className="text-[10px] text-[#e6d7be]">
                                    {p.remainingUses === null
                                      ? "∞"
                                      : `${p.remainingUses}/${p.maxUses ?? "?"}`}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3">
                          <p className="text-[11px] text-[#b9a48a]">
                            {pendingAoo
                              ? "Resolva o Ataque de Oportunidade no tabuleiro."
                              : "Turno de outro combatente. Avance pela IA ou assuma outro herói acima."}
                          </p>
                          <div className="flex flex-col gap-1.5">
                            <button
                              type="button"
                              disabled={Boolean(pendingAoo)}
                              onClick={applyAdvanceAiToHero}
                              className="w-full rounded-lg bg-sky-700 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
                            >
                              Avançar IA até minha vez
                            </button>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                disabled={Boolean(pendingAoo)}
                                onClick={() => applyAiStep(true)}
                                className="flex-1 rounded-lg border border-[#3a2a1c] bg-[#221812] py-1.5 text-[11px] text-[#f3e6d0] disabled:opacity-50"
                              >
                                1 ação IA
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(pendingAoo)}
                                onClick={() => applyAiStep(false)}
                                className="flex-1 rounded-lg border border-[#3a2a1c] bg-[#221812] py-1.5 text-[11px] text-[#f3e6d0] disabled:opacity-50"
                              >
                                1 turno IA
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* Fontes de luz reais da mochila do herói (se possuir no inventário) */}
                  {fogEnabled && activeHeroForLight && heroLightItems.length > 0 && (
                    <div className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3">
                      <p className="text-[11px] font-semibold text-[#d4a054]">
                        Fontes de luz na mochila ({activeHeroBuild?.name})
                      </p>
                      {heroLightItems.map((item) => {
                        const isLit = Boolean(
                          state.run.vision?.lightSources.some(
                            (s) =>
                              s.id === `hero-light:${activeHeroForLight}:${item.id}` &&
                              s.active,
                          ),
                        );
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              onChangeState(
                                toggleDryRunHeroLight(
                                  state,
                                  activeHeroForLight,
                                  item.id,
                                  !isLit,
                                ),
                              )
                            }
                            className={`w-full rounded-lg border py-1.5 text-[11px] font-medium ${
                              isLit
                                ? "border-[#d97736] bg-[#361d10] text-[#ffd4ad]"
                                : "border-[#3a2a1c] bg-[#221812] text-[#f0c36a]"
                            }`}
                          >
                            {isLit ? `Apagar ${item.label}` : `Acender ${item.label}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {sideTab === "initiative" && (
                <div className="space-y-1.5">
                  {projected.combat.initiative.map((entry, idx) => {
                    const c = projected.combat.combatants.find((item) => item.id === entry.id);
                    if (!c) return null;
                    const active =
                      projected.activeActorVisibleToViewer &&
                      idx === projected.combat.turnIndex;
                    const vitality =
                      state.viewRole === "player" ? projected.enemyVitality[c.id] : null;
                    const unitMode = getDryRunUnitControl(state, c.id);
                    return (
                      <div
                        key={c.id}
                        onMouseEnter={() => setHoverId(c.id)}
                        onMouseLeave={() => setHoverId(undefined)}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 transition-colors ${
                          active
                            ? "border-[#f0c36a] bg-[#2c1f16]"
                            : hoverId === c.id
                              ? "border-[#d4a054]/60 bg-[#221812]"
                              : "border-[#3a2a1c] bg-[#16100c]"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold">
                            <span className="mr-1.5 text-[#d4a054]">{entry.total}</span>
                            <span
                              className={
                                c.team === "party" ? "text-sky-200" : "text-orange-200"
                              }
                            >
                              {c.name}
                            </span>
                          </p>
                          <p className="text-[10px] text-[#8f7b65]">
                            ({c.position.x},{c.position.y})
                            {c.conditions.length > 0 ? ` · ${c.conditions.join(", ")}` : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-[11px] text-[#b9a48a]">
                            {c.team === "party" || projected.showEnemyHpNumbers
                              ? `${c.hp}/${c.maxHp} PV`
                              : (vitality?.label ?? "Ativo")}
                          </span>
                          {state.viewRole === "gm" && (
                            <button
                              type="button"
                              onClick={() =>
                                onChangeState(
                                  setDryRunUnitControl(
                                    state,
                                    c.id,
                                    unitMode === "manual" ? "ai" : "manual",
                                  ),
                                )
                              }
                              className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                                unitMode === "manual"
                                  ? "bg-[#c45c26] text-white"
                                  : "bg-sky-900/60 text-sky-200"
                              }`}
                            >
                              {unitMode === "manual" ? "Manual" : "IA"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {state.viewRole === "player" && projected.hiddenIds.size > 0 && (
                    <p className="pt-1 text-[10px] text-[#8f7b65]">
                      Inimigos fora do campo de visão não aparecem nesta vista de jogador.
                    </p>
                  )}
                </div>
              )}

              {sideTab === "log" && (
                <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
                  <CombatLogBody
                    combat={projected.combat}
                    builds={state.partyBuilds}
                    listClassName="max-h-[58vh] overflow-auto"
                  />
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
      {dryRunArtifactPower && projected.activeActor && (
        <ArtifactPowerModal
          mode="dry-run"
          actor={projected.activeActor}
          power={dryRunArtifactPower}
          combatants={projected.combat.combatants}
          onClose={() => setDryRunArtifactPower(null)}
          onConfirmSubstitute={(input) => {
            setActionError(null);
            try {
              const result = executeDryRunArtifactCast(state, {
                actorId: projected.activeActor!.id,
                artifactInstanceId: input.instanceId,
                artifactPowerId: input.powerId,
                sacrificedEntryId: input.sacrificedEntryId,
                spellId: input.targetSpellId,
                targetId: input.targetId,
                defensive: input.defensive,
                targetSpellInfo: input.targetSpellInfo,
              });
              onChangeState(result.state);
              setDryRunArtifactPower(null);
            } catch (err) {
              setActionError(err instanceof Error ? err.message : "Falha ao executar poder no ensaio.");
            }
          }}
        />
      )}
    </div>
  );
}
