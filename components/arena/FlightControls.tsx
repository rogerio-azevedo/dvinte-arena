"use client";

import {
  FLIGHT_STEP_FEET,
  getBestFlightCapability,
  hasAntimagicSuppressionAt,
  resolveSafeLandingCell,
  findFlightPath,
  type EffectiveFlightProfile,
} from "@/lib/rules/flight";
import {
  previewFlightTo,
  remainingFlyFeet,
} from "@/lib/rules/combat/engine";
import { formatMeters } from "@/lib/rules/combat/log-text";
import { hasCondition, isOutOfFight } from "@/lib/rules/conditions";
import {
  ceilingAt,
  combatantElevationFeet,
  elevationAt,
  isCombatantAirborne,
  verticalSpaceFeet,
} from "@/lib/rules/terrain";
import type { CombatAction, CombatState, Combatant, Position } from "@/lib/rules/types";
import type { ActionMode } from "./ActionBar";

export interface FlightHudSummary {
  canFly: boolean;
  airborne: boolean;
  profile: EffectiveFlightProfile | null;
  inAntimagic: boolean;
  currentElevationFeet: number;
  surfaceElevationFeet: number;
  relativeAltitudeFeet: number;
  ceilingFeet: number;
  maxAllowedElevationFeet: number;
  remainingFeet: number;
  minForwardMissingFeet: number;
}

export function getFlightHudSummary(
  combat: CombatState | null,
  actor: Combatant | null,
): FlightHudSummary | null {
  if (!combat || !actor) return null;
  const inAntimagic = hasAntimagicSuppressionAt(combat, actor);
  const profile = getBestFlightCapability(actor, { inAntimagic });
  const airborne = isCombatantAirborne(combat.map, actor);
  const hasNaturalOrSpellFlight = Boolean(profile) || airborne;
  if (!hasNaturalOrSpellFlight) return null;

  const currentElevationFeet = combatantElevationFeet(combat.map, actor);
  const surfaceElevationFeet = elevationAt(combat.map, actor.position);
  const relativeAltitudeFeet = Math.max(0, currentElevationFeet - surfaceElevationFeet);
  const ceilingFeet = ceilingAt(combat.map, actor.position);
  const actorHeight = verticalSpaceFeet(actor.size);
  const maxAllowedElevationFeet = Math.max(
    surfaceElevationFeet,
    Math.floor((ceilingFeet - actorHeight) / FLIGHT_STEP_FEET) * FLIGHT_STEP_FEET,
  );
  const remainingFeet = remainingFlyFeet(combat, actor);
  const forwardMoved = actor.flight?.forwardMovedThisTurnFeet ?? 0;
  const minForwardMissingFeet =
    airborne && profile && !profile.canHover
      ? Math.max(0, profile.minForwardFeet - forwardMoved)
      : 0;

  return {
    canFly: Boolean(profile) && !hasCondition(actor, "prone") && !hasCondition(actor, "disabled"),
    airborne,
    profile,
    inAntimagic,
    currentElevationFeet,
    surfaceElevationFeet,
    relativeAltitudeFeet,
    ceilingFeet,
    maxAllowedElevationFeet,
    remainingFeet,
    minForwardMissingFeet,
  };
}

export interface FlightStallWarning {
  missingFeet: number;
  minForwardFeet: number;
  elevationFeet: number;
  relativeAltitudeFeet: number;
  maneuverabilityLabelPt: string;
  quickLandAction: CombatAction | null;
}

export function findQuickLandAction(
  combat: CombatState,
  actor: Combatant,
): CombatAction | null {
  const summary = getFlightHudSummary(combat, actor);
  if (!summary || !summary.airborne || !summary.canFly || !summary.profile) {
    return null;
  }
  const { surfaceElevationFeet, remainingFeet, profile } = summary;
  const directDown = previewFlightTo(combat, actor.id, {
    x: actor.position.x,
    y: actor.position.y,
    elevationFeet: surfaceElevationFeet,
  });
  if (directDown) {
    return {
      type: "fly",
      actorId: actor.id,
      destination: { x: actor.position.x, y: actor.position.y },
      destinationElevationFeet: surfaceElevationFeet,
      flightPath: directDown.flightPath,
      flightIntent: "land",
    };
  }
  const landing = resolveSafeLandingCell(combat, actor, actor.position);
  const singleCap = Math.min(remainingFeet, profile.effectiveSpeedFeet);
  if (landing && singleCap >= 5) {
    const found = findFlightPath(
      combat,
      actor,
      profile,
      {
        x: landing.position.x,
        y: landing.position.y,
        elevationFeet: landing.elevationFeet,
      },
      singleCap,
      { maxExpansions: 500 },
    );
    if (found) {
      return {
        type: "fly",
        actorId: actor.id,
        destination: landing.position,
        destinationElevationFeet: landing.elevationFeet,
        flightPath: found.path,
        flightIntent: "land",
      };
    }
  }
  return null;
}

export function getFlightStallWarning(
  combat: CombatState | null,
  actor: Combatant | null,
): FlightStallWarning | null {
  if (!combat || !actor) return null;
  const summary = getFlightHudSummary(combat, actor);
  if (!summary || !summary.airborne || !summary.profile || summary.minForwardMissingFeet <= 0) {
    return null;
  }
  if (actor.flight?.mode !== "flying" || actor.flight.gmManualOverride) {
    return null;
  }
  return {
    missingFeet: summary.minForwardMissingFeet,
    minForwardFeet: summary.profile.minForwardFeet,
    elevationFeet: summary.currentElevationFeet,
    relativeAltitudeFeet: summary.relativeAltitudeFeet,
    maneuverabilityLabelPt: summary.profile.rules.labelPt,
    quickLandAction: findQuickLandAction(combat, actor),
  };
}

/**
 * Retorna todos os combatentes vivos empilhados na mesma coluna `(x, y)` ordenados do mais alto para o mais baixo.
 */
export function stackedColumnCombatants(
  combat: CombatState,
  pos: Position,
): Array<{ combatant: Combatant; elevationFeet: number; relativeAltitudeFeet: number }> {
  const surf = elevationAt(combat.map, pos);
  return combat.combatants
    .filter(
      (c) =>
        c.position.x === pos.x &&
        c.position.y === pos.y &&
        !isOutOfFight(c) &&
        !hasCondition(c, "dead") &&
        c.hp > -10,
    )
    .map((combatant) => {
      const elevationFeet = combatantElevationFeet(combat.map, combatant);
      return {
        combatant,
        elevationFeet,
        relativeAltitudeFeet: Math.max(0, elevationFeet - surf),
      };
    })
    .sort((a, b) => b.elevationFeet - a.elevationFeet || a.combatant.name.localeCompare(b.combatant.name, "pt-BR"));
}

export function FlightControls({
  combat,
  actor,
  legal,
  mode,
  targetElevationFeet,
  disabled,
  phone = false,
  feedback,
  onMode,
  onTargetElevationChange,
  onFlyAction,
  onFeedback,
}: {
  combat: CombatState;
  actor: Combatant;
  legal: CombatAction[];
  mode: ActionMode;
  targetElevationFeet: number;
  disabled: boolean;
  phone?: boolean;
  feedback?: string | null;
  onMode: (mode: ActionMode) => void;
  onTargetElevationChange: (elevFeet: number) => void;
  onFlyAction: (action: CombatAction) => void;
  onFeedback: (msg: string | null) => void;
}) {
  const summary = getFlightHudSummary(combat, actor);
  if (!summary) return null;

  const {
    canFly,
    airborne,
    profile,
    currentElevationFeet,
    surfaceElevationFeet,
    relativeAltitudeFeet,
    maxAllowedElevationFeet,
    remainingFeet,
    minForwardMissingFeet,
  } = summary;

  const canStepLayerUp = targetElevationFeet + FLIGHT_STEP_FEET <= maxAllowedElevationFeet;
  const canStepLayerDown = targetElevationFeet - FLIGHT_STEP_FEET >= 0;

  const handleAscendStep = () => {
    if (disabled) return;
    if (!canFly || !profile) {
      onFeedback(
        hasCondition(actor, "prone")
          ? "Levante-se antes de voar."
          : "Sem capacidade de voo disponível agora.",
      );
      return;
    }
    const nextElev = currentElevationFeet + FLIGHT_STEP_FEET;
    if (nextElev > maxAllowedElevationFeet) {
      onFeedback(`Teto máximo atingido (${formatMeters(summary.ceilingFeet)}).`);
      return;
    }
    if (remainingFeet < 5) {
      onFeedback("Deslocamento de voo esgotado neste turno.");
      return;
    }
    // Se manobrabilidade exige ângulo 45° (ex.: Average/Poor/Clumsy), seleciona a camada superior em modo Voar
    // em vez de tentar contornar a arena em espiral para voltar à mesma coluna!
    if (profile.rules.maxUpAngleDeg < 90) {
      onMode("fly");
      onTargetElevationChange(nextElev);
      onFeedback(
        `Manobrabilidade ${profile.rules.labelPt} exige avançar ao subir: escolha um quadrado azul na camada ${formatMeters(nextElev)}.`,
      );
      return;
    }
    // Se manobrabilidade permite subir reto (90°), executa subida imediata de 5 pés (+1,5 m) validada pelo motor.
    const directPreview = previewFlightTo(combat, actor.id, {
      x: actor.position.x,
      y: actor.position.y,
      elevationFeet: nextElev,
    });
    if (directPreview && directPreview.flightPath.length === 2) {
      onFeedback(null);
      onTargetElevationChange(nextElev);
      onFlyAction({
        type: "fly",
        actorId: actor.id,
        destination: { x: actor.position.x, y: actor.position.y },
        destinationElevationFeet: nextElev,
        flightPath: directPreview.flightPath,
        flightIntent: airborne ? "fly" : "takeoff",
      });
      return;
    }
    onFeedback(
      `Não é possível subir para ${formatMeters(nextElev)} (orçamento restante ${formatMeters(remainingFeet)}, teto ou obstáculo).`,
    );
  };

  const handleDescendStep = () => {
    if (disabled) return;
    if (!canFly || !profile) {
      onFeedback("Sem capacidade de voo disponível agora.");
      return;
    }
    if (currentElevationFeet <= surfaceElevationFeet) {
      onFeedback("Já está no nível da superfície.");
      return;
    }
    const nextElev = Math.max(surfaceElevationFeet, currentElevationFeet - FLIGHT_STEP_FEET);
    if (profile.rules.maxDownAngleDeg < 90) {
      onMode("fly");
      onTargetElevationChange(nextElev);
      onFeedback(
        `Manobrabilidade ${profile.rules.labelPt} exige avançar ao descer: escolha um quadrado azul em ${formatMeters(nextElev)}.`,
      );
      return;
    }
    const directPreview = previewFlightTo(combat, actor.id, {
      x: actor.position.x,
      y: actor.position.y,
      elevationFeet: nextElev,
    });
    if (directPreview && directPreview.flightPath.length === 2) {
      onFeedback(null);
      onTargetElevationChange(nextElev);
      onFlyAction({
        type: "fly",
        actorId: actor.id,
        destination: { x: actor.position.x, y: actor.position.y },
        destinationElevationFeet: nextElev,
        flightPath: directPreview.flightPath,
        flightIntent: directPreview.groundedAtEnd ? "land" : "fly",
      });
      return;
    }
    onFeedback(
      `Não é possível descer para ${formatMeters(nextElev)} (orçamento restante ${formatMeters(remainingFeet)} ou célula ocupada abaixo).`,
    );
  };

  const handleTakeoff = () => {
    if (disabled || airborne) return;
    if (!canFly || !profile) {
      onFeedback(
        hasCondition(actor, "prone")
          ? "Levante-se antes de decolar."
          : "Voo indisponível neste momento.",
      );
      return;
    }
    const upElev = surfaceElevationFeet + FLIGHT_STEP_FEET;
    const directUp = previewFlightTo(combat, actor.id, {
      x: actor.position.x,
      y: actor.position.y,
      elevationFeet: upElev,
    });
    if (directUp) {
      onFeedback(null);
      onTargetElevationChange(upElev);
      onMode("fly");
      onFlyAction({
        type: "fly",
        actorId: actor.id,
        destination: { x: actor.position.x, y: actor.position.y },
        destinationElevationFeet: upElev,
        flightPath: directUp.flightPath,
        flightIntent: "takeoff",
      });
      return;
    }
    const takeoffCandidate = legal.find(
      (a) => a.type === "fly" && a.flightIntent === "takeoff",
    );
    if (takeoffCandidate && takeoffCandidate.destinationElevationFeet !== undefined) {
      onFeedback(null);
      onTargetElevationChange(takeoffCandidate.destinationElevationFeet);
      onMode("fly");
      onFlyAction(takeoffCandidate);
      return;
    }
    onMode("fly");
    onTargetElevationChange(Math.min(maxAllowedElevationFeet, upElev));
    onFeedback("Selecione um quadrado azul destacado para decolar.");
  };

  const handleLand = () => {
    if (disabled || !airborne) return;
    if (!canFly || !profile) {
      onFeedback("Sem controle de voo ativo para pousar.");
      return;
    }
    const landAction = findQuickLandAction(combat, actor);
    if (landAction) {
      onFeedback(null);
      onTargetElevationChange(landAction.destinationElevationFeet ?? surfaceElevationFeet);
      onFlyAction(landAction);
      return;
    }
    onFeedback(
      `Solo fora do alcance de pouso neste turno (altitude ${formatMeters(relativeAltitudeFeet)}, restante ${formatMeters(remainingFeet)}). Use ↓ para descer.`,
    );
  };

  const handleHover = () => {
    if (disabled || !airborne) return;
    if (!profile?.canHover) {
      onFeedback(
        `Manobrabilidade ${profile?.rules.labelPt ?? "atual"} não permite pairar (exige deslocamento mínimo para frente).`,
      );
      return;
    }
    onFeedback(null);
    onFlyAction({
      type: "fly",
      actorId: actor.id,
      destination: { ...actor.position },
      destinationElevationFeet: currentElevationFeet,
      flightPath: [
        { x: actor.position.x, y: actor.position.y, elevationFeet: currentElevationFeet },
      ],
      flightIntent: "hover",
    });
  };

  const altitudeSummary = airborne
    ? relativeAltitudeFeet !== currentElevationFeet
      ? `Alt. ${formatMeters(currentElevationFeet)} (+${formatMeters(relativeAltitudeFeet)} solo)`
      : `Alt. +${formatMeters(currentElevationFeet)}`
    : `Solo ${formatMeters(currentElevationFeet)}`;

  const btnBase = phone
    ? "h-8 shrink-0 rounded-lg border px-2 text-[11px] font-medium transition-colors disabled:opacity-40"
    : "h-7 shrink-0 rounded-lg border px-2 text-xs font-medium transition-colors disabled:opacity-40";

  return (
    <div
      role="region"
      aria-label="Controles de voo"
      className={`pointer-events-auto flex flex-col items-center gap-1 ${phone ? "w-full max-w-full" : ""}`}
    >
      <div
        className={`flex max-w-full flex-wrap items-center justify-center rounded-xl border border-sky-400/45 bg-[#0c1d2b]/92 text-sky-100 shadow-lg backdrop-blur-md ${
          phone ? "w-full gap-1 px-2 py-1" : "gap-1.5 px-2.5 py-1"
        }`}
      >
        <span
          className="shrink-0 text-[11px] font-semibold text-sky-300"
          title={
            profile
              ? `Voo ${formatMeters(profile.effectiveSpeedFeet)} · Manobrabilidade ${profile.rules.labelPt}${profile.canHover ? " · Pode pairar" : ` · Mín. frente ${formatMeters(profile.minForwardFeet)}`}`
              : "Sem voo ativo"
          }
        >
          ✦ {altitudeSummary}
          {profile ? ` · ${profile.rules.labelPt}` : ""}
          {canFly ? ` · Voo ${formatMeters(remainingFeet)}` : ""}
        </span>

        {minForwardMissingFeet > 0 && (
          <span
            role="status"
            className="shrink-0 rounded-md border border-amber-400/55 bg-amber-950/85 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
            title="Sem deslocamento mínimo para frente antes do fim do turno, a criatura entra em estol e cai."
          >
            ⚠ Mín. {formatMeters(minForwardMissingFeet)} p/ não estolar
          </span>
        )}

        <button
          type="button"
          disabled={disabled || !canFly || remainingFeet < 5}
          aria-label="Subir 1,5 m"
          title="Subir 1,5 m (5 pés · consome deslocamento de voo)"
          className={`${btnBase} border-sky-400/45 bg-sky-900/70 text-sky-50 hover:bg-sky-800/85`}
          onClick={handleAscendStep}
        >
          ↑ +1,5 m
        </button>

        <button
          type="button"
          disabled={disabled || !canFly || !airborne || remainingFeet < 5}
          aria-label="Descer 1,5 m"
          title="Descer 1,5 m (5 pés · descida ao dobro da velocidade)"
          className={`${btnBase} border-sky-400/45 bg-sky-900/70 text-sky-50 hover:bg-sky-800/85`}
          onClick={handleDescendStep}
        >
          ↓ −1,5 m
        </button>

        {!airborne ? (
          <button
            type="button"
            disabled={disabled || !canFly || remainingFeet < 5}
            aria-label="Decolar"
            className={`${btnBase} border-cyan-300/60 bg-cyan-800/80 text-white hover:bg-cyan-700/90`}
            onClick={handleTakeoff}
          >
            Decolar
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={disabled || !canFly || remainingFeet < 5}
              aria-label="Pousar"
              className={`${btnBase} border-emerald-400/55 bg-emerald-900/75 text-emerald-50 hover:bg-emerald-800/85`}
              onClick={handleLand}
            >
              Pousar
            </button>
            {profile?.canHover && (
              <button
                type="button"
                disabled={disabled || !canFly}
                aria-label="Pairar"
                className={`${btnBase} border-sky-300/40 bg-slate-800/85 text-sky-100 hover:bg-slate-700/90`}
                onClick={handleHover}
              >
                Pairar
              </button>
            )}
          </>
        )}

        {mode === "fly" && canFly && (
          <div
            role="group"
            aria-label="Seletor de altitude de destino"
            className="flex shrink-0 items-center gap-1 rounded-lg border border-sky-300/35 bg-[#07131d] px-1.5 py-0.5"
          >
            <span className="text-[10px] text-sky-300">Camada</span>
            <button
              type="button"
              disabled={disabled || !canStepLayerDown}
              aria-label="Diminuir camada alvo em 1,5 m"
              className="h-6 w-6 rounded bg-sky-950 text-xs font-bold text-sky-100 hover:bg-sky-900 disabled:opacity-35"
              onClick={() => {
                onFeedback(null);
                onTargetElevationChange(Math.max(0, targetElevationFeet - FLIGHT_STEP_FEET));
              }}
            >
              −
            </button>
            <span
              aria-label="Altitude da camada alvo"
              className="min-w-11 text-center text-[11px] font-semibold tabular-nums text-white"
            >
              {formatMeters(targetElevationFeet)}
            </span>
            <button
              type="button"
              disabled={disabled || !canStepLayerUp}
              aria-label="Aumentar camada alvo em 1,5 m"
              className="h-6 w-6 rounded bg-sky-950 text-xs font-bold text-sky-100 hover:bg-sky-900 disabled:opacity-35"
              onClick={() => {
                onFeedback(null);
                onTargetElevationChange(
                  Math.min(maxAllowedElevationFeet, targetElevationFeet + FLIGHT_STEP_FEET),
                );
              }}
            >
              +
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <p
          role="alert"
          className="rounded-lg border border-amber-400/50 bg-[#2b1a10]/95 px-2.5 py-1 text-[11px] font-medium text-amber-100 shadow-lg"
        >
          {feedback}
        </p>
      )}
    </div>
  );
}

export function StackedColumnPicker({
  entries,
  mode,
  phone = false,
  onSelect,
  onClose,
}: {
  entries: Array<{ combatant: Combatant; elevationFeet: number; relativeAltitudeFeet: number }>;
  mode: ActionMode;
  phone?: boolean;
  onSelect: (combatantId: string) => void;
  onClose: () => void;
}) {
  if (entries.length < 2) return null;
  return (
    <div
      role="dialog"
      aria-label="Selecionar combatente na coluna vertical"
      className={`pointer-events-auto rounded-2xl border border-sky-400/45 bg-[#121a22]/96 p-2.5 text-[#f3e6d0] shadow-2xl backdrop-blur-md ${
        phone ? "w-full max-w-xs" : "w-64"
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-sky-300">
          Coluna empilhada (topo → solo)
        </p>
        <button
          type="button"
          aria-label="Fechar seletor de coluna"
          className="rounded px-1.5 py-0.5 text-[11px] text-[#b9a48a] hover:bg-white/10"
          onClick={onClose}
        >
          ✕
        </button>
      </div>
      <div className="space-y-1">
        {entries.map(({ combatant, elevationFeet, relativeAltitudeFeet }) => (
          <button
            key={combatant.id}
            type="button"
            onClick={() => {
              onSelect(combatant.id);
              onClose();
            }}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#d4a054]/25 bg-[#1e2935] px-2.5 py-2 text-left text-xs hover:border-sky-400/60 hover:bg-[#263544]"
          >
            <span className="truncate font-medium text-white">
              {mode === "cast" ? `Alvo: ${combatant.name}` : combatant.name}
            </span>
            <span
              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                relativeAltitudeFeet > 0
                  ? "bg-sky-900/80 text-sky-200"
                  : "bg-[#3a2a1c] text-[#e6d7be]"
              }`}
            >
              {relativeAltitudeFeet > 0
                ? `+${formatMeters(relativeAltitudeFeet)}`
                : elevationFeet > 0
                  ? `Terreno ${formatMeters(elevationFeet)}`
                  : "Solo"}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
