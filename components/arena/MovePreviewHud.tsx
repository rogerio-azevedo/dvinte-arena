"use client";

import { formatMeters } from "@/lib/rules/combat/log-text";
import type { FlightSquarePreview, MoveSquarePreview } from "@/lib/rules/combat/engine";

export function MovePreviewHud({
  preview,
  flightPreview,
  phone = false,
}: {
  preview?: MoveSquarePreview | null;
  flightPreview?: FlightSquarePreview | null;
  phone?: boolean;
}) {
  if (flightPreview) {
    const elevDelta = flightPreview.toElevationFeet - flightPreview.fromElevationFeet;
    const intentLabel =
      flightPreview.intent === "takeoff"
        ? "Decolar"
        : flightPreview.intent === "land"
          ? "Pousar"
          : flightPreview.intent === "hover"
            ? "Pairar"
            : "Voar";

    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Prévia do percurso aéreo"
        className={`pointer-events-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-2xl border border-sky-400/55 bg-[#0b1a26]/94 px-3 py-1.5 text-xs text-sky-50 shadow-xl backdrop-blur-md ${
          phone ? "text-[11px]" : ""
        }`}
      >
        <span className="font-semibold text-sky-300">
          {intentLabel} · {formatMeters(flightPreview.distanceFeet)}
        </span>

        <span className="text-sky-400/40" aria-hidden="true">
          ·
        </span>

        <span
          className={
            flightPreview.spendsStandardAction ? "font-medium text-amber-300" : "text-sky-100/90"
          }
        >
          Restam {formatMeters(flightPreview.remainingAfterFeet)}
          {flightPreview.spendsStandardAction ? " · consome Pad" : ""}
        </span>

        <span className="text-sky-400/40" aria-hidden="true">
          ·
        </span>

        <span className="text-cyan-200">
          {flightPreview.groundedAtEnd
            ? `Solo (${formatMeters(flightPreview.toElevationFeet)})`
            : `Alt. ${formatMeters(flightPreview.toElevationFeet)}${
                flightPreview.relativeAltitudeFeet !== flightPreview.toElevationFeet
                  ? ` (+${formatMeters(flightPreview.relativeAltitudeFeet)} solo)`
                  : ""
              }`}
          {elevDelta !== 0
            ? elevDelta > 0
              ? ` ↑ +${formatMeters(elevDelta)}`
              : ` ↓ −${formatMeters(Math.abs(elevDelta))}`
            : ""}
        </span>

        {flightPreview.aooCount > 0 && (
          <>
            <span className="text-sky-400/40" aria-hidden="true">
              ·
            </span>
            <span className="font-semibold text-orange-300">
              ⚠ {flightPreview.aooCount} AoO
            </span>
          </>
        )}

        {flightPreview.minForwardWarningPt && (
          <>
            <span className="text-sky-400/40" aria-hidden="true">
              ·
            </span>
            <span className="font-medium text-amber-300">
              ⚠ {flightPreview.minForwardWarningPt}
            </span>
          </>
        )}
      </div>
    );
  }

  if (!preview) return null;
  const { active, mode } = preview;
  const squares = Math.max(0, active.path.length - 1);
  const elevDelta = active.elevationDeltaFeet;

  const borderClass =
    mode === "step" ? "border-[#7de4f0]/45" : "border-[#9fd67f]/45";

  const remainingText =
    mode === "step"
      ? "Resta 0 m (encerra mov. · mantém Pad/Total)"
      : active.spendsStandardAction
        ? `Restam ${formatMeters(active.remainingAfterFeet)} · consome Pad`
        : active.moveActionRemainingAfterFeet === active.remainingAfterFeet
          ? `Restam ${formatMeters(active.remainingAfterFeet)}`
          : `Restam ${formatMeters(active.moveActionRemainingAfterFeet)} (até ${formatMeters(active.remainingAfterFeet)} c/ Pad)`;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Prévia do percurso"
      className={`pointer-events-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-2xl border bg-[#1a120e]/92 px-3 py-1.5 text-xs text-[#f3e6d0] shadow-xl backdrop-blur-md ${borderClass} ${
        phone ? "text-[11px]" : ""
      }`}
    >
      <span className="font-semibold text-[#f0c36a]">
        {mode === "step"
          ? "Passo de ajuste · 1,5 m"
          : `${formatMeters(active.distanceFeet)} (${squares === 1 ? "1 quad." : `${squares} quad.`})`}
      </span>

      <span className="text-[#d4a054]/40" aria-hidden="true">
        ·
      </span>

      <span className={active.spendsStandardAction ? "font-medium text-[#f0c36a]" : "text-[#d5c3a8]"}>
        {remainingText}
      </span>

      {elevDelta !== 0 && (
        <>
          <span className="text-[#d4a054]/40" aria-hidden="true">
            ·
          </span>
          <span className="text-[#fde68a]">
            {elevDelta > 0 ? `↑ +${formatMeters(elevDelta)}` : `↓ −${formatMeters(Math.abs(elevDelta))}`}
          </span>
        </>
      )}
    </div>
  );
}
