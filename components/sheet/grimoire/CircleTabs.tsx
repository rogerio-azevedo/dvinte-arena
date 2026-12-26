"use client";

import type { GrimoireCircleView, GrimoireProgressionView } from "@/lib/game/grimoire-view";

export type SelectedCircleFilter = "all" | number;

interface CircleTabsProps {
  progression: GrimoireProgressionView;
  selectedCircle: SelectedCircleFilter;
  onSelectCircle: (circle: SelectedCircleFilter) => void;
  combatMode: boolean;
  showLockedCircles: boolean;
  onToggleLockedCircles: () => void;
}

function statusSymbolAndLabel(circle: GrimoireCircleView): {
  symbol: string;
  srLabel: string;
  cardTone: string;
} {
  switch (circle.occupancyState) {
    case "overbooked":
      return {
        symbol: "⚠",
        srLabel: "sobreocupado",
        cardTone: "border-red-700/80 bg-red-950/35 text-red-100",
      };
    case "full":
      return {
        symbol: "✓",
        srLabel: "preenchido",
        cardTone: "border-emerald-700/70 bg-emerald-950/25 text-[#f3e6d0]",
      };
    case "partial":
      return {
        symbol: "•",
        srLabel: "parcial",
        cardTone: "border-[#d4a054]/60 bg-[#21160e] text-[#f3e6d0]",
      };
    case "empty":
      return {
        symbol: "○",
        srLabel: "vazio",
        cardTone: "border-[#3a2a1c] bg-[#16100c] text-[#d4c2a8]",
      };
    case "locked":
    default:
      return {
        symbol: "🔒",
        srLabel: "bloqueado",
        cardTone: "border-[#2a1f16] bg-[#120d0a] text-[#7c6a57]",
      };
  }
}

export function CircleTabs({
  progression,
  selectedCircle,
  onSelectCircle,
  combatMode,
  showLockedCircles,
  onToggleLockedCircles,
}: CircleTabsProps) {
  const isSpontaneous = progression.casting === "spontaneous";
  const unlockedCircles = progression.circles.filter(
    (c) => c.capacity.totalCap > 0 || c.totalPrepared > 0 || c.knownCap > 0 || c.knownCount > 0,
  );
  const lockedCircles = progression.circles.filter(
    (c) => !unlockedCircles.some((u) => u.circle === c.circle),
  );
  const visibleCircles = showLockedCircles ? progression.circles : unlockedCircles;

  if (progression.casterLevel <= 0 && visibleCircles.length === 0) {
    return null;
  }

  return (
    <nav
      aria-label="Navegação por círculo de magia"
      data-testid="grimoire-circle-tabs"
      className="grid gap-2 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={selectedCircle === "all"}
            onClick={() => onSelectCircle("all")}
            className={`min-h-[40px] rounded-lg border px-3 text-xs font-semibold transition sm:min-h-[34px] ${
              selectedCircle === "all"
                ? "border-[#c45c26] bg-[#c45c26] text-white"
                : "border-[#3a2a1c] bg-[#1c140e] text-[#e6d7be] hover:border-[#d4a054]"
            }`}
          >
            Todos ({unlockedCircles.length})
          </button>
          <span className="text-[11px] text-[#9b866e]">
            Clique em um círculo para focar ou em Todos para visão geral
          </span>
        </div>

        {lockedCircles.length > 0 && (
          <button
            type="button"
            aria-pressed={showLockedCircles}
            onClick={onToggleLockedCircles}
            className="min-h-[34px] rounded-full border border-[#3a2a1c] px-2.5 text-[10px] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f3e6d0]"
          >
            {showLockedCircles
              ? "Ocultar círculos bloqueados"
              : `Mostrar bloqueados (${lockedCircles.length})`}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 md:grid-cols-5">
        {visibleCircles.map((c) => {
          const selected = selectedCircle === c.circle;
          const { symbol, srLabel, cardTone } = statusSymbolAndLabel(c);
          const locked = c.occupancyState === "locked";

          const primaryRatio = isSpontaneous
            ? combatMode && c.spontaneousRuntimeRemaining !== null
              ? `${c.spontaneousRuntimeRemaining}/${c.spontaneousRuntimeMax ?? c.totalCap} rest.`
              : `${c.knownCount}/${c.knownCap} conh.`
            : combatMode && c.totalRemaining !== null
              ? `${c.totalRemaining}/${c.totalPrepared} pront.`
              : `${c.totalPrepared}/${c.totalCap}`;

          const subDetail = locked
            ? c.capacity.abilityEligible
              ? "Nível insuf."
              : `Req. ${c.capacity.abilityRequired}`
            : isSpontaneous
              ? `${c.totalCap}/dia · CD ${c.dc}`
              : c.capacity.domainCap > 0
                ? `N ${c.normalPrepared}/${c.capacity.normalCap} · D ${c.domainPrepared}/${c.capacity.domainCap} · CD ${c.dc}`
                : c.totalFree > 0
                  ? `${c.totalFree} ${c.totalFree === 1 ? "livre" : "livres"} · CD ${c.dc}`
                  : `CD ${c.dc}`;

          return (
            <button
              key={c.circle}
              type="button"
              data-testid={`circle-tab-${c.circle}`}
              aria-pressed={selected}
              aria-label={`${c.circle}º círculo, ${primaryRatio}, estado ${srLabel}, CD ${c.dc}`}
              title={c.capacity.blockedReasonPt ?? `${c.circle}º círculo · CD ${c.dc}`}
              onClick={() => onSelectCircle(selected ? "all" : c.circle)}
              className={`min-h-[54px] min-w-0 rounded-lg border px-2.5 py-1.5 text-left transition ${
                selected
                  ? "border-[#f0c36a] bg-[#2c1d12] ring-1 ring-[#f0c36a]/70"
                  : `${cardTone} hover:border-[#d4a054]`
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-[#f0c36a]">{c.circle}º</span>
                <span className="text-[11px] font-semibold">
                  {primaryRatio}{" "}
                  <span aria-hidden="true" className="text-[10px]">
                    {symbol}
                  </span>
                </span>
              </div>
              <div className="mt-0.5 truncate text-[10px] text-[#b9a48a]">{subDetail}</div>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
