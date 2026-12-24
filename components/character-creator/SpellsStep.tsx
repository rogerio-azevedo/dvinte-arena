"use client";

import { useCompendium } from "@/components/compendium/CompendiumContext";
import { getClass } from "@/lib/data/srd";
import { assignPreparedSlots } from "@/lib/game/build-character";
import { SPELLS, getSpell } from "@/lib/rules/spells/catalog";

export function SpellsStep({
  classId,
  spells,
  spellBudget,
  onAddSpell,
  onRemoveSpell,
  onAutoFill,
}: {
  classId: string;
  spells: string[];
  spellBudget: number[];
  onAddSpell: (spellId: string) => void;
  onRemoveSpell: (spellId: string) => void;
  onAutoFill: () => void;
}) {
  const { openEntry } = useCompendium();
  const cls = getClass(classId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#16100c] px-3.5 py-2.5">
        <p className="text-xs text-[#b9a48a]">
          {cls.casting === "spontaneous"
            ? "Escolha as magias conhecidas. Cada conjuração gasta um espaço daquele círculo."
            : "Preencha os espaços do dia. A mesma magia pode ocupar mais de um espaço."}
        </p>
        <button
          type="button"
          onClick={onAutoFill}
          className="rounded-full border border-[#d4a054]/50 bg-[#2a1c14] px-3 py-1 text-xs font-medium text-[#f5cf82] hover:border-[#d4a054]"
        >
          Preencher recomendadas
        </button>
      </div>

      {spellBudget.map((count, slotLevel) => {
        if (!count) return null;
        const options = SPELLS.filter((spell) => {
          if (!spell.classes.includes(classId as "wizard" | "sorcerer" | "cleric")) return false;
          return cls.casting === "spontaneous"
            ? spell.level === slotLevel
            : spell.level <= slotLevel;
        });
        const assigned =
          cls.casting === "prepared" ? assignPreparedSlots(spells, spellBudget) : null;
        const chosen = assigned
          ? assigned[slotLevel] ?? []
          : spells.filter((id) => getSpell(id).level === slotLevel);
        const full = chosen.length >= count;

        return (
          <div key={slotLevel} className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[#d4a054]">
                {slotLevel === 0 ? "Truques (0º círculo)" : `${slotLevel}º círculo`}
              </p>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs ${
                  full
                    ? "bg-emerald-950/60 text-emerald-300"
                    : "bg-[#2a1c14] text-[#efc383]"
                }`}
              >
                {chosen.length}/{count}
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {options.map((spell) => {
                const copies = chosen.filter((id) => id === spell.id).length;
                const canAdd =
                  chosen.length < count && !(cls.casting === "spontaneous" && copies > 0);
                return (
                  <div
                    key={spell.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                      copies > 0
                        ? "border-[#c45c26]/70 bg-[#251811]"
                        : "border-[#3a2a1c] bg-[#140f0c]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-[#f0e2c0]">
                          {spell.name}
                        </span>
                        <button
                          type="button"
                          title={`Ver ${spell.name} no Compêndio`}
                          aria-label={`Ver ${spell.name} no Compêndio`}
                          onClick={() => openEntry(spell.id, { kind: "spell" })}
                          className="text-[11px] text-[#7a6855] hover:text-[#d4a054]"
                        >
                          ⓘ
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs text-[#b9a48a]">{spell.description}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {copies > 0 && (
                        <span className="w-4 text-center text-sm font-semibold text-[#d4a054]">
                          {copies}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={copies <= 0}
                        className="h-7 w-7 rounded-lg bg-[#3a2a1c] text-sm disabled:opacity-30"
                        onClick={() => onRemoveSpell(spell.id)}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        disabled={!canAdd}
                        className="h-7 w-7 rounded-lg bg-[#c45c26] text-sm text-white disabled:opacity-30"
                        onClick={() => onAddSpell(spell.id)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
