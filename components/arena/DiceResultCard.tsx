"use client";

import { useEffect, useRef, useState } from "react";
import type { DiceBatch, DiceStage } from "@/lib/game/dice-feed";
import { stageSummary } from "@/lib/game/dice-feed";
import { attackBreakdownText } from "@/lib/rules/combat/log-text";
import type { DiceZoneRect } from "@/lib/dice3d/zone";

const STORAGE_KEY = "dvinte:panel:dice-result";
/** Space kept for the card when a saved position falls outside a smaller screen. */
const CARD_ROOM = { w: 256, h: 112 };

interface CardPos {
  x: number;
  y: number;
}

function outcomeLabel(stage: DiceStage): string | null {
  if (stage.outcome === "immune") return "IMUNE";
  if (stage.kind === "save") {
    if (stage.outcome === "success") return "RESISTIU";
    if (stage.outcome === "partial") return "PARCIAL";
    if (stage.outcome === "fail") return "FALHOU";
    return null;
  }
  if (stage.kind === "opposed") {
    if (stage.outcome === "success") return "VENCEU";
    if (stage.outcome === "fail") return "FALHOU";
    return null;
  }
  if (stage.kind === "skill" || stage.kind === "sr" || stage.kind === "concentration" || stage.kind === "special") {
    if (stage.outcome === "success") return "SUCESSO";
    if (stage.outcome === "fail") return "FALHA";
    return null;
  }
  if (stage.kind !== "attack") return null;
  if (stage.outcome === "crit") return "CRÍTICO";
  if (stage.outcome === "hit") return "ACERTO";
  if (stage.outcome === "miss") return "ERRO";
  return null;
}

function resultBadge(stages: DiceStage[]): string | null {
  const primary = stages.find(
    (stage) =>
      stage.kind === "attack" ||
      stage.kind === "save" ||
      stage.kind === "opposed" ||
      stage.kind === "skill" ||
      stage.kind === "sr" ||
      stage.kind === "concentration" ||
      stage.kind === "special",
  );
  return primary ? outcomeLabel(primary) : stages[0]?.kind === "heal" ? "CURA" : null;
}

function badgeColor(badge: string): string {
  if (badge === "CRÍTICO") return "crit-glow text-[#f0c36a]";
  if (badge === "SUCESSO" || badge === "RESISTIU" || badge === "VENCEU") return "text-[#86efac]";
  if (badge === "IMUNE" || badge === "PARCIAL") return "text-[#93c5fd]";
  return badge === "ERRO" || badge === "FALHA" || badge === "FALHOU" ? "text-[#e08a7a]" : "text-[#d4a054]";
}

/** Phone version: two lines docked in the action panel, so the board stays clear. */
export function DiceResultLine({
  stages,
  batch,
}: {
  stages: DiceStage[];
  batch?: DiceBatch | null;
}) {
  const [first, ...rest] = stages;
  if (!first) return null;
  const badge = resultBadge(stages);
  const groupPrefix =
    batch?.presentationGroup?.kind === "whirlwind"
      ? `Giratório ${batch.presentationGroup.index}/${batch.presentationGroup.total} · `
      : "";
  const extras = rest
    .filter((stage) => stage.kind !== "confirm" || stage.outcome === "fail")
    .map((stage) =>
      stage.kind === "confirm"
        ? `Crítico não confirmado (${stage.total})`
        : stage.dealt !== undefined
          ? `${stage.label} ${stage.dealt} (${stage.drLabel ?? "RD"})`
          : `${stage.label} ${stage.total}`,
    );

  return (
    <div
      data-testid="dice-result-line"
      className="flex h-8 min-w-0 flex-1 items-center justify-between gap-2 leading-4 text-[#f3e6d0]"
    >
      <div className="min-w-0">
        <p className="truncate">{`${groupPrefix}${first.label}`}</p>
        <p className="truncate text-[#b9a48a]">{[stageSummary(first), ...extras].join(" · ")}</p>
      </div>
      {badge && <p className={`shrink-0 text-sm font-semibold tracking-wide ${badgeColor(badge)}`}>{badge}</p>}
    </div>
  );
}

function loadPos(): CardPos | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CardPos>;
    if (typeof parsed.x !== "number" || typeof parsed.y !== "number") return null;
    return { x: parsed.x, y: parsed.y };
  } catch {
    return null;
  }
}

function savePos(pos: CardPos) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pos));
}

export function DiceResultCard({
  batch,
  stages,
  zone,
  fading,
}: {
  batch: DiceBatch | null;
  stages: DiceStage[];
  zone: DiceZoneRect | null;
  fading?: boolean;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const [pos, setPos] = useState<CardPos | null>(() => loadPos());

  useEffect(() => {
    if (pos) savePos(pos);
  }, [pos]);

  if (!batch || !zone || stages.length === 0) return null;
  const badge = resultBadge(stages);

  const clamp = (nextX: number, nextY: number) => {
    const node = cardRef.current;
    const parent = node?.offsetParent as HTMLElement | null;
    if (!node || !parent) return { x: nextX, y: nextY };
    return {
      x: Math.max(8, Math.min(nextX, Math.max(8, parent.clientWidth - node.offsetWidth - 8))),
      y: Math.max(8, Math.min(nextY, Math.max(8, parent.clientHeight - node.offsetHeight - 8))),
    };
  };

  const currentPos = (): CardPos => {
    if (pos) return pos;
    const node = cardRef.current;
    const parent = node?.offsetParent as HTMLElement | null;
    if (!node || !parent) return { x: 0, y: 56 };
    const box = node.getBoundingClientRect();
    const origin = parent.getBoundingClientRect();
    return { x: box.left - origin.left, y: box.top - origin.top };
  };

  return (
    <div
      ref={cardRef}
      data-testid="dice-result-card"
      className={`absolute z-30 w-[min(280px,calc(100%-24px))] cursor-move select-none transition-opacity duration-300 ${
        pos ? "" : "-translate-x-1/2"
      } ${fading ? "pointer-events-none opacity-0" : "pointer-events-auto opacity-100"}`}
      style={
        pos
          ? {
              left: Math.max(8, Math.min(pos.x, zone.w - CARD_ROOM.w)),
              top: Math.max(8, Math.min(pos.y, zone.h - CARD_ROOM.h)),
            }
          : { left: "50%", top: 56 }
      }
      onPointerDown={(event) => {
        const origin = currentPos();
        drag.current = { dx: event.clientX - origin.x, dy: event.clientY - origin.y };
        if (!pos) setPos(origin);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic events and already-released pointers cannot be captured.
        }
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        setPos(clamp(event.clientX - drag.current.dx, event.clientY - drag.current.dy));
      }}
      onPointerUp={(event) => {
        drag.current = null;
        try {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        } catch {
          // jsdom and already-released pointers cannot release capture.
        }
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
    >
      <div className="dice-result-pop rounded-2xl border border-[#d4a054]/30 bg-[#1a120e]/45 px-3 py-2 text-center shadow-2xl backdrop-blur-sm">
        {batch.presentationGroup?.kind === "whirlwind" && (
          <p
            data-testid="dice-whirlwind-header"
            className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#f0c36a] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
          >
            Ataque Giratório ({batch.presentationGroup.index}/{batch.presentationGroup.total})
          </p>
        )}
        <p className="text-sm text-[#f3e6d0] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">{stages[0]?.label ?? batch.actorName}</p>
        {stages.map((stage, stageIndex) => {
          const breakdown =
            stage.kind === "attack" ||
            stage.kind === "skill" ||
            stage.kind === "save" ||
            stage.kind === "concentration" ||
            stage.kind === "sr"
              ? attackBreakdownText({ modifiers: stage.modifiers, cover: stage.cover, ac: stage.dc })
              : "";
          const showDirectSummary =
            stage.kind === "attack" ||
            stage.kind === "skill" ||
            stage.kind === "save" ||
            stage.kind === "opposed" ||
            stage.kind === "sr" ||
            stage.kind === "concentration" ||
            stage.kind === "special";
          return (
            <p key={`${stage.kind}-${stage.total}-${stageIndex}`} className="mt-1 text-xs text-[#f3e6d0]/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
              {showDirectSummary
                ? stageSummary(stage)
                : `${stage.label}: ${stageSummary(stage)}`}
              {breakdown ? <span className="mt-1 block">{breakdown}</span> : null}
            </p>
          );
        })}
        {badge && (
          <p
            className={`mt-2 text-sm font-semibold tracking-wide drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${badgeColor(badge)}`}
          >
            {badge}
          </p>
        )}
      </div>
    </div>
  );
}
