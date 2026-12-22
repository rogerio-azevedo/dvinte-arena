"use client";

import { formatMeters } from "@/lib/rules/combat/log-text";
import type { MoveSquarePreview } from "@/lib/rules/combat/engine";

function uniqueReactorNames(preview: MoveSquarePreview): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const trigger of preview.active.aooTriggers) {
    for (const reactor of trigger.reactors) {
      if (seen.has(reactor.id)) continue;
      seen.add(reactor.id);
      names.push(reactor.name);
    }
  }
  return names;
}

export function MovePreviewHud({
  preview,
  phone = false,
  onToggleDirect,
}: {
  preview: MoveSquarePreview;
  phone?: boolean;
  onToggleDirect?: () => void;
}) {
  const { active, safe, directAlternative, usingDirect, mode } = preview;
  const squares = Math.max(0, active.path.length - 1);
  const reactors = uniqueReactorNames(preview);
  const hasRisk = active.aooCount > 0;
  const elevDelta = active.elevationDeltaFeet;

  const borderClass =
    mode === "step"
      ? "border-[#7de4f0]/45"
      : hasRisk
        ? "border-[#e07a72]/60"
        : "border-[#9fd67f]/45";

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

      <span className="text-[#d4a054]/40" aria-hidden="true">
        ·
      </span>

      {hasRisk ? (
        <span className="rounded-full bg-[#6e2418]/90 px-2 py-0.5 font-medium text-[#ffd0c7]">
          ⚠ AoO ({active.aooCount}): {reactors.join(", ")}
        </span>
      ) : (
        <span
          className={`rounded-full px-2 py-0.5 font-medium ${
            mode === "step"
              ? "bg-[#1c4b55]/90 text-[#c9f4fa]"
              : "bg-[#24451e]/90 text-[#c8f2b2]"
          }`}
        >
          Sem AoO
        </span>
      )}

      {directAlternative && (
        <>
          <span className="text-[#d4a054]/40" aria-hidden="true">
            ·
          </span>
          {onToggleDirect ? (
            <button
              type="button"
              onClick={onToggleDirect}
              className="rounded-full border border-[#d4a054]/30 bg-[#2b1f17] px-2 py-0.5 text-[11px] text-[#e6d7be] hover:bg-[#3a2a1c]"
            >
              {usingDirect
                ? `Usar segura (${formatMeters(safe.distanceFeet)})`
                : `Atalho direto (${formatMeters(directAlternative.distanceFeet)}, ${directAlternative.aooCount} AoO) · Shift`}
            </button>
          ) : (
            <span className="text-[11px] text-[#b9a48a]">
              {usingDirect
                ? `Solte Shift p/ segura (${formatMeters(safe.distanceFeet)})`
                : `Shift: direta (${formatMeters(directAlternative.distanceFeet)}, ${directAlternative.aooCount} AoO)`}
            </span>
          )}
        </>
      )}
    </div>
  );
}
