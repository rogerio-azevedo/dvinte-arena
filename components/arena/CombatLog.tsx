"use client";

import { useEffect, useRef, useState } from "react";
import { FloatingPanel } from "./FloatingPanel";
import type { CharacterBuild, CombatEvent, CombatState } from "@/lib/rules/types";

function diceChips(event: CombatEvent): string[] {
  if (!event.dice?.length) return [];
  return event.dice.map((die) => `d${die.sides} ${die.value}`);
}

export function CombatLog({
  combat,
  builds,
  onRect,
}: {
  combat: CombatState;
  builds: CharacterBuild[];
  onRect?: (rect: { x: number; y: number; w: number; h: number } | null) => void;
}) {
  const [tab, setTab] = useState<"log" | "party">("log");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [combat.log.length, tab]);

  return (
    <FloatingPanel
      id="log"
      title="Registro"
      defaultX={9999}
      defaultY={16}
      onRect={onRect}
    >
      <div className="mb-2 flex gap-1">
        <button
          type="button"
          className={`rounded px-2 py-1 text-xs ${tab === "log" ? "bg-[#c45c26]" : "bg-[#3a2a1c]"}`}
          onClick={() => setTab("log")}
        >
          Registro
        </button>
        <button
          type="button"
          className={`rounded px-2 py-1 text-xs ${tab === "party" ? "bg-[#c45c26]" : "bg-[#3a2a1c]"}`}
          onClick={() => setTab("party")}
        >
          Grupo
        </button>
      </div>
      {tab === "party" ? (
        <ul className="space-y-1 text-sm text-[#b9a48a]">
          {builds.map((build) => (
            <li key={build.id}>
              {build.name} nv{build.level} · {build.xp} XP
            </li>
          ))}
        </ul>
      ) : (
        <ol className="max-h-[min(420px,50vh)] space-y-1 overflow-auto text-xs text-[#b9a48a]">
          {combat.log.slice(-40).map((entry, index) => (
            <li
              key={`${entry.type}-${index}`}
              className={
                entry.type === "turn" || entry.type === "round"
                  ? "border-t border-[#d4a054]/20 pt-1 font-semibold text-[#d4a054]"
                  : entry.type === "hit" || entry.type === "crit"
                    ? "text-[#f0c36a]"
                    : entry.type === "damage"
                      ? "text-[#e08a7a]"
                      : entry.type === "heal"
                        ? "text-emerald-300"
                        : undefined
              }
            >
              {diceChips(entry).map((chip, chipIndex) => (
                <span
                  key={`${chip}-${chipIndex}`}
                  className="mr-1 rounded bg-[#3a2a1c] px-1 text-[10px] text-[#f0c36a]"
                >
                  [{chip}]
                </span>
              ))}
              {entry.message}
            </li>
          ))}
          <div ref={endRef} />
        </ol>
      )}
    </FloatingPanel>
  );
}
