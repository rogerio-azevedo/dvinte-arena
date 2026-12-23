"use client";

import { useCompendium } from "@/components/compendium/CompendiumContext";
import type { CompendiumCharacterContext } from "@/lib/data/compendium/display";
import { SPELLS } from "@/lib/data/srd";

export function SpellsPanel({
  spells,
  remaining,
  character,
}: {
  spells: string[];
  remaining?: { id: string; remaining: number }[];
  character?: CompendiumCharacterContext;
}) {
  const { openEntry } = useCompendium();
  if (spells.length === 0) return <p className="text-sm text-[#b9a48a]">Este herói não conjura magias.</p>;
  return (
    <ul className="grid gap-2">
      {spells.map((id) => {
        const spell = SPELLS.find((item) => item.id === id);
        const uses = remaining?.find((item) => item.id === id);
        const label = spell?.name ?? id;
        return (
          <li key={id} className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <p className="text-sm text-[#f0e2c0]">{label}</p>
                <button
                  type="button"
                  aria-label={`Consultar magia ${label} no compêndio`}
                  title="Ver regra completa, CD e alcance no Compêndio"
                  onClick={() => openEntry(id, { kind: "spell", character })}
                  className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#d4a054] hover:border-[#d4a054]"
                >
                  ⓘ
                </button>
              </div>
              {uses && (
                <span className="text-xs text-[#d4a054]">
                  {uses.remaining} pronta{uses.remaining === 1 ? "" : "s"}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#b9a48a]">{spell?.description}</p>
          </li>
        );
      })}
    </ul>
  );
}
