"use client";

import type { DiceBatch, DiceStage } from "@/lib/game/dice-feed";
import { stageSummary } from "@/lib/game/dice-feed";
import type { DiceZoneRect } from "@/lib/dice3d/zone";

function outcomeLabel(stage: DiceStage): string | null {
  if (stage.kind !== "attack") return null;
  if (stage.outcome === "crit") return "CRÍTICO";
  if (stage.outcome === "hit") return "ACERTO";
  if (stage.outcome === "miss") return "ERRO";
  return null;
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
  if (!batch || !zone || stages.length === 0) return null;
  const attack = stages.find((stage) => stage.kind === "attack");
  const badge = attack ? outcomeLabel(attack) : stages[0]?.kind === "heal" ? "CURA" : null;
  const placeBelow = zone.y < 160;

  return (
    <div
      className={`pointer-events-none absolute z-30 w-[min(280px,calc(100%-24px))] transition-opacity duration-300 ${
        fading ? "opacity-0" : "opacity-100"
      }`}
      style={{
        left: Math.max(12, zone.x),
        top: placeBelow ? zone.y + zone.size + 8 : Math.max(12, zone.y - 8),
        transform: placeBelow ? undefined : "translateY(-100%)",
      }}
    >
      <div className="dice-result-pop rounded-2xl border border-[#d4a054]/30 bg-[#1a120e]/82 px-3 py-2 text-center shadow-2xl backdrop-blur-md">
        <p className="text-sm text-[#f3e6d0]">{stages[0]?.label ?? batch.actorName}</p>
        {stages.map((stage) => (
          <p key={`${stage.kind}-${stage.total}`} className="mt-1 text-xs text-[#b9a48a]">
            {stage.kind === "attack" || stage.kind === "confirm" ? stageSummary(stage) : `${stage.label}: ${stageSummary(stage)}`}
          </p>
        ))}
        {badge && (
          <p
            className={`mt-2 text-sm font-semibold tracking-wide ${
              badge === "CRÍTICO"
                ? "crit-glow text-[#f0c36a]"
                : badge === "ERRO"
                  ? "text-[#e08a7a]"
                  : "text-[#d4a054]"
            }`}
          >
            {badge}
          </p>
        )}
      </div>
    </div>
  );
}
