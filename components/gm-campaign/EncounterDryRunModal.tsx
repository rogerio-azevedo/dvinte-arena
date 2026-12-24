"use client";

import { useMemo, useRef, useState } from "react";
import { ArenaBoard3D, type ArenaBoardHandle } from "@/components/ArenaBoard3D";
import { CombatLogBody } from "@/components/arena/CombatLog";
import { DiceResultCard, DiceResultLine } from "@/components/arena/DiceResultCard";
import { useCombatPresentation } from "@/components/arena/useCombatPresentation";
import { usePhone } from "@/components/arena/usePhone";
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
import type { BoardPathPreview } from "@/lib/minis/board-scene";
import { getSpell } from "@/lib/rules/spells/catalog";
import type {
  CombatAction,
  CombatState,
  CombatantArtifactPowerSnapshot,
  HighlightSquare,
  Position,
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

function actionLabel(action: CombatAction, combat: CombatState): string {
  const target = action.targetId
    ? combat.combatants.find((c) => c.id === action.targetId)?.name
    : undefined;
  const actor = combat.combatants.find((c) => c.id === action.actorId);
  const attackName = action.attackId
    ? actor?.attacks.find((a) => a.id === action.attackId)?.name
    : undefined;
  const styleSuffix =
    action.style === "rapid-shot"
      ? " (Tiro Rápido)"
      : action.style === "manyshot"
        ? " (Tiro Múltiplo)"
        : action.style === "whirlwind"
          ? " (Ataque Giratório)"
          : "";

  const nonlethalSuffix =
    action.damageMode === "nonlethal"
      ? (actor?.justiciarLevel ?? 0) >= 1
        ? " [Sob Custódia · não letal]"
        : " [Não letal −4]"
      : "";

  switch (action.type) {
    case "attack":
      return `Atacar ${target ?? ""}${attackName ? ` · ${attackName}` : ""}${styleSuffix}${nonlethalSuffix}`;
    case "full-attack":
      return `Ataque total ${target ?? ""}${styleSuffix}${nonlethalSuffix}`;
    case "charge":
      return `Investida em ${target ?? ""}${styleSuffix}${nonlethalSuffix}`;
    case "cast": {
      let spellName = action.spellId ?? "Magia";
      if (action.spellId) {
        try {
          spellName = getSpell(action.spellId).name;
        } catch {
          spellName = action.spellId;
        }
      }
      return `Magia: ${spellName}${action.defensive ? " (defensiva)" : ""}${target ? ` → ${target}` : ""}`;
    }
    case "climb":
      return `Escalar${action.destination ? ` (${action.destination.x},${action.destination.y})` : ""}${action.accelerated ? " acelerado" : ""}`;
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
    case "monster-ability":
      return `Habilidade: ${action.abilityId ?? "especial"}${target ? ` → ${target}` : ""}`;
    case "lay-on-hands":
      return `Impor Mãos${target ? ` → ${target}` : ""}`;
    case "stabilize":
      return `Estabilizar ${target ?? ""}`;
    case "grapple-start":
      return `Agarrar ${target ?? ""}`;
    case "grapple-escape":
      if (action.holdId === "restraint" && actor?.restraint) {
        return action.escapeMethod === "escape-artist"
          ? `Escapar das amarras (Arte da Fuga CD ${actor.restraint.useRopeDc})`
          : `Escapar das amarras (Força CD ${actor.restraint.strengthDc})`;
      }
      return `Soltar-se (${action.escapeMethod === "escape-artist" ? "Arte da Fuga" : action.escapeMethod === "strength" ? "Força" : "Agarrar"})`;
    case "grapple-damage":
      return "Causar dano no agarrar";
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
    case "use-item":
      return `Usar item (${action.itemId ?? "consumível"})`;
    case "end-turn":
      return "Encerrar turno";
    default:
      return action.type;
  }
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
  const [hoveredSquare, setHoveredSquare] = useState<Position | null>(null);
  const [moveSubMode, setMoveSubMode] = useState<"move" | "step">("move");
  const [attackDamageMode, setAttackDamageMode] = useState<"lethal" | "nonlethal">("lethal");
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

  const canStep = projected.legalActions.some((a) => a.type === "five-foot-step");
  const effectiveMoveMode = moveSubMode === "step" && canStep ? "step" : "move";

  const highlights: HighlightSquare[] = useMemo(() => {
    if (state.mode !== "play" || !projected.isControlledTurn) return [];
    const byKey = new Map<string, HighlightSquare>();
    for (const act of projected.legalActions) {
      if (effectiveMoveMode === "step") {
        if (act.type === "five-foot-step" && act.destination) {
          byKey.set(`${act.destination.x},${act.destination.y}`, {
            x: act.destination.x,
            y: act.destination.y,
            tone: "step",
          });
        }
        continue;
      }
      if ((act.type === "move" || act.type === "climb") && act.destination) {
        const key = `${act.destination.x},${act.destination.y}`;
        if (!byKey.has(key) || act.type === "climb") {
          byKey.set(key, {
            x: act.destination.x,
            y: act.destination.y,
            tone: act.type === "climb" ? "climb" : "move",
          });
        }
      }
      if (
        (act.type === "attack" || act.type === "charge") &&
        act.targetId
      ) {
        const target = projected.combat.combatants.find((c) => c.id === act.targetId);
        if (target) {
          const key = `${target.position.x},${target.position.y}`;
          if (!byKey.has(key)) {
            byKey.set(key, {
              x: target.position.x,
              y: target.position.y,
              tone: act.type === "charge" ? "charge" : "melee",
            });
          }
        }
      }
    }
    return Array.from(byKey.values());
  }, [state.mode, projected, effectiveMoveMode]);

  const pathPreview: BoardPathPreview | null = useMemo(() => {
    if (state.mode !== "play" || !projected.isControlledTurn || !hoveredSquare) return null;
    const actor = projected.activeActor;
    if (!actor) return null;
    const matching = projected.legalActions.find(
      (a) =>
        (effectiveMoveMode === "step"
          ? a.type === "five-foot-step"
          : a.type === "move" || a.type === "climb") &&
        a.destination?.x === hoveredSquare.x &&
        a.destination?.y === hoveredSquare.y,
    );
    if (!matching || !matching.destination) return null;
    const path = matching.path?.length ? matching.path : [actor.position, matching.destination];
    return {
      path,
      tone: matching.type === "five-foot-step" ? "step" : "move",
    };
  }, [state.mode, projected, hoveredSquare, effectiveMoveMode]);

  const allNonMoveActions = useMemo(() => {
    const seen = new Set<string>();
    const list: CombatAction[] = [];
    for (const act of projected.legalActions) {
      if (
        act.type === "move" ||
        act.type === "five-foot-step" ||
        act.type === "face" ||
        act.type === "aoo" ||
        act.type === "decline-aoo"
      ) {
        continue;
      }
      const key = `${act.type}|${act.targetId ?? ""}|${act.attackId ?? ""}|${act.spellId ?? ""}|${act.style ?? ""}|${act.amount ?? ""}|${act.edgeId ?? ""}|${act.defensive ? 1 : 0}|${act.damageMode ?? "lethal"}|${act.restraintKind ?? ""}|${act.escapeMethod ?? ""}|${act.holdId ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(act);
    }
    return list;
  }, [projected.legalActions]);

  const hasNonlethalOption = allNonMoveActions.some((a) => a.damageMode === "nonlethal");
  const effectiveDamageMode: "lethal" | "nonlethal" = hasNonlethalOption
    ? attackDamageMode
    : "lethal";
  const nonMoveActions = useMemo(
    () =>
      allNonMoveActions.filter((a) => {
        if (a.type !== "attack" && a.type !== "full-attack" && a.type !== "charge") return true;
        if ((a.damageMode ?? "lethal") === effectiveDamageMode) return true;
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
      }),
    [allNonMoveActions, effectiveDamageMode],
  );

  function applyPlayerAction(action: CombatAction) {
    setActionError(null);
    try {
      const result = executeDryRunAction(state, action);
      onChangeState(result.state);
      setHoveredSquare(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Ação recusada pelo motor.");
    }
  }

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

  function handleSquareClick(pos: Position) {
    if (state.mode !== "play" || !projected.isControlledTurn) return;
    const chosen =
      projected.legalActions.find(
        (a) =>
          (effectiveMoveMode === "step"
            ? a.type === "five-foot-step"
            : a.type === "move" || a.type === "climb") &&
          a.destination?.x === pos.x &&
          a.destination?.y === pos.y,
      ) ??
      projected.legalActions.find(
        (a) =>
          (a.type === "move" || a.type === "five-foot-step" || a.type === "climb") &&
          a.destination?.x === pos.x &&
          a.destination?.y === pos.y,
      );
    if (chosen) {
      applyPlayerAction(chosen);
    }
  }

  function handleTokenClick(tokenId: string) {
    if (state.mode !== "play" || !projected.isControlledTurn) return;
    const attackAct =
      projected.legalActions.find(
        (a) => a.type === "attack" && a.targetId === tokenId && !a.style,
      ) ??
      projected.legalActions.find((a) => a.type === "attack" && a.targetId === tokenId) ??
      projected.legalActions.find((a) => a.type === "charge" && a.targetId === tokenId) ??
      projected.legalActions.find((a) => a.type === "lay-on-hands" && a.targetId === tokenId) ??
      projected.legalActions.find((a) => a.type === "stabilize" && a.targetId === tokenId) ??
      projected.legalActions.find((a) => a.type === "grapple-start" && a.targetId === tokenId);
    if (attackAct) {
      applyPlayerAction(attackAct);
    }
  }

  const pendingAoo = state.run.combat.pendingAoo;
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
              combat={presentation.displayCombat}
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
              highlights={highlights}
              pathPreview={pathPreview}
              canDragCurrent={state.mode === "play" && projected.isControlledTurn && !presentation.presenting}
              fx={presentation.view.fx}
              dice={presentation.boardDice}
              holdFalls={presentation.holdFalls}
              onSquare={handleSquareClick}
              onHoverSquare={setHoveredSquare}
              onToken={handleTokenClick}
              onDrop={(pos) => {
                handleSquareClick(pos);
                return true;
              }}
              onAnimatingChange={presentation.setAnimating}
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
            {phone &&
              presentation.view.batch &&
              presentation.view.visibleStages.length > 0 && (
                <div className="pointer-events-none absolute inset-x-2 bottom-2 z-30 rounded-xl border border-[#d4a054]/40 bg-[#1a120e]/92 px-3 py-1.5 shadow-xl backdrop-blur-sm">
                  <DiceResultLine stages={presentation.view.visibleStages} />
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
              </div>
            )}

            {/* Prompt de Ataque de Oportunidade no modo jogável */}
            {projected.canResolvePendingAoo && pendingAoo && (
              <div className="absolute left-1/2 top-16 z-30 w-[min(360px,calc(100%-24px))] -translate-x-1/2 rounded-2xl border border-[#c45c26] bg-[#1a120e]/95 p-4 shadow-2xl">
                <p className="text-sm font-semibold text-[#f0c36a]">
                  Ataque de Oportunidade disponível!
                </p>
                <p className="mt-1 text-xs text-[#b9a48a]">
                  {state.run.combat.combatants.find((c) => c.id === pendingAoo.reactorId)?.name}{" "}
                  pode atacar{" "}
                  {state.run.combat.combatants.find((c) => c.id === pendingAoo.moverId)?.name} (
                  {pendingAoo.reason}).
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      applyPlayerAction({ type: "aoo", actorId: pendingAoo.reactorId })
                    }
                    className="flex-1 rounded-lg bg-[#c45c26] py-2 text-xs font-semibold text-white"
                  >
                    Atacar (AoO)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyPlayerAction({ type: "decline-aoo", actorId: pendingAoo.reactorId })
                    }
                    className="flex-1 rounded-lg bg-[#3a2a1c] py-2 text-xs text-[#f3e6d0]"
                  >
                    Deixar passar
                  </button>
                </div>
              </div>
            )}

            {/* Aviso/erro flutuante */}
            {(actionError || state.lastNotice) && (
              <div className="absolute inset-x-3 bottom-3 z-20 mx-auto flex max-w-lg items-center justify-between gap-2 rounded-xl border border-[#d4a054]/50 bg-[#1a120e]/95 px-3 py-2 text-xs shadow-xl">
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
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-700/50 bg-emerald-950/30 px-3 py-2 text-[11px] text-emerald-200">
                            <span>
                              Sua vez ({projected.activeActor?.name ?? controlledHero?.name})!
                              Clique no tabuleiro para mover ou no inimigo para atacar.
                            </span>
                          </div>

                          {/* Modo de movimento: Caminhar vs Passo de 1,5m */}
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setMoveSubMode("move")}
                              className={`flex-1 rounded-lg border py-1.5 text-[11px] font-medium ${
                                effectiveMoveMode === "move"
                                  ? "border-emerald-500/70 bg-emerald-950/50 text-emerald-200"
                                  : "border-[#3a2a1c] bg-[#16100c] text-[#b9a48a]"
                              }`}
                            >
                              Mover / Escalar
                            </button>
                            <button
                              type="button"
                              disabled={!canStep}
                              onClick={() => setMoveSubMode("step")}
                              className={`flex-1 rounded-lg border py-1.5 text-[11px] font-medium disabled:opacity-40 ${
                                effectiveMoveMode === "step"
                                  ? "border-cyan-500/70 bg-cyan-950/50 text-cyan-200"
                                  : "border-[#3a2a1c] bg-[#16100c] text-[#b9a48a]"
                              }`}
                            >
                              Passo 1,5m (sem AoO)
                            </button>
                          </div>

                          {/* Poderes de artefato no Ensaio (cópia isolada, não consome instância real) */}
                          {projected.activeActor &&
                            (projected.activeActor.artifactPowers ?? []).filter(
                              (p) =>
                                p.kind === "substitute-prepared-spell" &&
                                (!p.requireIdentified || p.identified) &&
                                (!p.requireEquipped || p.equipState === "equipped") &&
                                (p.remainingUses === null || p.remainingUses > 0),
                            ).length > 0 && (
                              <div className="space-y-1.5 rounded-xl border border-[#d4a054]/50 bg-[#23170f] p-2.5">
                                <p className="text-[11px] font-semibold text-[#f0c36a]">
                                  Artefatos (ensaio isolado)
                                </p>
                                {(projected.activeActor.artifactPowers ?? [])
                                  .filter(
                                    (p) =>
                                      p.kind === "substitute-prepared-spell" &&
                                      (!p.requireIdentified || p.identified) &&
                                      (!p.requireEquipped || p.equipState === "equipped") &&
                                      (p.remainingUses === null || p.remainingUses > 0),
                                  )
                                  .map((p) => (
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

                          {/* Ações legais D&D 3.5 */}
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
                                {(projected.activeActor?.justiciarLevel ?? 0) >= 1
                                  ? "Sob Custódia (não letal)"
                                  : "Não letal (−4)"}
                              </button>
                            </div>
                          )}
                          <div className="grid grid-cols-1 gap-1.5">
                            {nonMoveActions.slice(0, 20).map((act, idx) => (
                              <button
                                key={`${act.type}-${act.targetId ?? ""}-${act.attackId ?? ""}-${act.spellId ?? ""}-${act.damageMode ?? "lethal"}-${act.restraintKind ?? ""}-${idx}`}
                                type="button"
                                onClick={() => applyPlayerAction(act)}
                                className={`rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                                  act.type === "end-turn"
                                    ? "border border-[#3a2a1c] bg-[#221812] text-[#b9a48a] hover:text-white"
                                    : act.damageMode === "nonlethal"
                                      ? "bg-sky-800 text-white hover:bg-sky-700"
                                      : act.type === "grapple-hog-tie" || act.type === "grapple-pin"
                                        ? "bg-teal-800 text-white hover:bg-teal-700"
                                        : "bg-[#c45c26] text-white hover:bg-[#d9692f]"
                                }`}
                              >
                                {actionLabel(act, projected.combat)}
                              </button>
                            ))}
                          </div>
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
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${
                          active
                            ? "border-[#f0c36a] bg-[#2c1f16]"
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
