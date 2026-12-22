"use client";

import { useState } from "react";
import { damageRows, type DamageTally } from "@/lib/game/damage-meter";
import type { CharacterBuild } from "@/lib/rules/types";

export function DamageMeter({
  builds,
  current,
  accumulated,
}: {
  builds: CharacterBuild[];
  current: DamageTally;
  accumulated: DamageTally;
}) {
  const [tab, setTab] = useState<"current" | "total">("current");
  const rows = damageRows(tab === "current" ? current : accumulated, builds);

  return (
    <div>
      <div className="mb-2 flex gap-1">
        <button
          type="button"
          className={`rounded px-2 py-1 text-xs ${tab === "current" ? "bg-[#c45c26]" : "bg-[#3a2a1c]"}`}
          onClick={() => setTab("current")}
        >
          Luta atual
        </button>
        <button
          type="button"
          className={`rounded px-2 py-1 text-xs ${tab === "total" ? "bg-[#c45c26]" : "bg-[#3a2a1c]"}`}
          onClick={() => setTab("total")}
        >
          Acumulado
        </button>
      </div>
      <ol className="space-y-2">
        {rows.map((row) => (
          <li key={row.id}>
            <div className="flex items-center justify-between gap-2 text-xs text-[#f3e6d0]">
              <span className="truncate">{row.name}</span>
              <span className="shrink-0 text-[#d4a054]">
                {row.damage} · {Math.round(row.share * 100)}%
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#3a2a1c]">
              <div
                className="h-full bg-[#c45c26]"
                style={{ width: `${Math.round(row.bar * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
