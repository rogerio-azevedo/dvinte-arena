"use client";

import { useEffect, useRef, useState } from "react";
import { FloatingPanel } from "./FloatingPanel";
import { logTag } from "@/lib/rules/combat/log-text";
import type { CharacterBuild, CombatEvent, CombatState } from "@/lib/rules/types";

const TAG_CLASS: Record<string, string> = {
  Crítico: "bg-[#7a4b12] text-[#f0c36a]",
  Investida: "bg-[#c45c26] text-white",
  Ajuste: "bg-[#3a5a40] text-[#d8f3dc]",
  Retirada: "bg-[#3d4f6f] text-[#d6e4ff]",
  "Defesa total": "bg-[#1e3a5f] text-[#dbeafe]",
  Oportunidade: "bg-[#7a4b12] text-[#f0c36a]",
  Queda: "bg-[#7f1d1d] text-[#fecaca]",
  Furtivo: "bg-[#3b1d5c] text-[#e9d5ff]",
  Resistência: "bg-[#1e3a5f] text-[#bfdbfe]",
  Veneno: "bg-[#14532d] text-[#86efac]",
  RM: "bg-[#312e81] text-[#c7d2fe]",
  Concentração: "bg-[#1e4640] text-[#a7f3d0]",
  Paralisia: "bg-[#581c87] text-[#f3e8ff]",
  Estabilizar: "bg-[#14532d] text-[#bbf7d0]",
  Morrendo: "bg-[#7f1d1d] text-[#fecaca]",
  Derrubar: "bg-[#78350f] text-[#fde68a]",
  Agarrar: "bg-[#6b2d1b] text-[#fed7aa]",
  Constrição: "bg-[#7c2d12] text-[#ffedd5]",
  Escalar: "bg-[#365314] text-[#d9f99d]",
  "Não letal": "bg-[#1d4ed8] text-[#dbeafe]",
  Exaurir: "bg-[#1e40af] text-[#bfdbfe]",
  Incapacitante: "bg-[#6d28d9] text-[#ede9fe]",
  Imobilizar: "bg-[#9a3412] text-[#ffedd5]",
  Algemar: "bg-[#0f766e] text-[#ccfbf1]",
  Escape: "bg-[#3f6212] text-[#ecfccb]",
  Cambaleante: "bg-[#92400e] text-[#fef3c7]",
  Inconsciente: "bg-[#334155] text-[#e2e8f0]",
  "Rajada Mística": "bg-[#581c87] text-[#f3e8ff]",
  "Fogo Infernal": "bg-[#991b1b] text-[#fee2e2]",
  "Glaive Mística": "bg-[#6b21a8] text-[#f3e8ff]",
  "Glaive Infernal": "bg-[#9a3412] text-[#ffedd5]",
  "Escudo Infernal": "bg-[#b91c1c] text-[#fef2f2]",
  Resiliência: "bg-[#065f46] text-[#d1fae5]",
  "Infusão Infernal": "bg-[#7c2d12] text-[#ffedd5]",
  Naberius: "bg-[#115e59] text-[#ccfbf1]",
  "Pacto de Alma": "bg-[#1e3a8a] text-[#dbeafe]",
  "Falha Arcana": "bg-[#78350f] text-[#fef3c7]",
  Fortificação: "bg-[#3f3f46] text-[#f4f4f5]",
  Camuflagem: "bg-[#312e81] text-[#e0e7ff]",
};

export function visibleLog(log: CombatEvent[]): CombatEvent[] {
  return log.slice(-200);
}

function diceChips(event: CombatEvent): string[] {
  if (!event.dice?.length) return [];
  return event.dice.map((die) => `d${die.sides} ${die.value}`);
}

function entryTag(event: CombatEvent): string | null {
  return logTag(event.tag ?? event.type);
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
  return (
    <FloatingPanel
      id="log"
      title="Registro"
      defaultX={9999}
      defaultY={16}
      resizable={{
        defaultW: 400,
        defaultH: 380,
        minW: 280,
        maxW: 640,
        minH: 160,
        maxH: 620,
      }}
      onRect={onRect}
    >
      <CombatLogBody combat={combat} builds={builds} listClassName="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-2" />
    </FloatingPanel>
  );
}

export function CombatLogBody({
  combat,
  builds,
  listClassName = "",
}: {
  combat: CombatState;
  builds: CharacterBuild[];
  listClassName?: string;
}) {
  const [tab, setTab] = useState<"log" | "party">("log");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [combat.log.length, tab]);

  return (
    <>
      <div className="mb-3 flex shrink-0 flex-wrap gap-2 text-sm leading-[1.5]">
        <button
          type="button"
          className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === "log" ? "bg-[#975023] text-white" : "bg-[#3a2a1c] text-[#e8d9be]"}`}
          aria-pressed={tab === "log"}
          onClick={() => setTab("log")}
        >
          Registro
        </button>
        <button
          type="button"
          className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === "party" ? "bg-[#975023] text-white" : "bg-[#3a2a1c] text-[#e8d9be]"}`}
          aria-pressed={tab === "party"}
          onClick={() => setTab("party")}
        >
          Grupo
        </button>
      </div>
      {tab === "party" ? (
        <ul className="min-h-0 flex-1 space-y-2 overflow-auto text-sm leading-[1.5] text-[#e8d9be] sm:text-[15px]">
          {builds.map((build) => (
            <li key={build.id} className="break-words">
              {build.name} nv{build.level} · {build.xp} XP
            </li>
          ))}
        </ul>
      ) : (
        <ol className={`min-w-0 space-y-2 break-words text-sm leading-[1.5] text-[#e8d9be] sm:text-[15px] ${listClassName}`}>
          {visibleLog(combat.log).map((entry, index) => {
            const tag = entryTag(entry);
            return (
              <li
                key={`${entry.type}-${index}`}
                className={
                  entry.type === "turn" || entry.type === "round"
                    ? "border-t border-[#d4a054]/30 pt-2 font-semibold text-[#f0c36a]"
                    : entry.type === "hit" || entry.type === "crit"
                      ? "text-[#f0c36a]"
                      : entry.type === "damage" || entry.type === "fall-impact" || entry.type === "down"
                        ? "text-[#ffb6a6]"
                        : entry.type === "heal"
                          ? "text-emerald-300"
                          : undefined
                }
              >
                {tag && (
                  <span className={`mr-1 inline-block rounded px-1.5 py-0.5 text-xs font-medium leading-[1.4] ${TAG_CLASS[tag] ?? "bg-[#3a2a1c]"}`}>
                    {tag}
                  </span>
                )}
                {diceChips(entry).map((chip, chipIndex) => (
                  <span
                    key={`${chip}-${chipIndex}`}
                    className="mr-1 inline-block rounded bg-[#3a2a1c] px-1.5 py-0.5 text-xs font-medium leading-[1.4] text-[#f9d98e]"
                  >
                    [{chip}]
                  </span>
                ))}
                {entry.message}
              </li>
            );
          })}
          <div ref={endRef} />
        </ol>
      )}
    </>
  );
}
