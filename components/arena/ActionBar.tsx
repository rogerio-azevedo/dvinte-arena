"use client";

import { useEffect, useState } from "react";
import { getSpell } from "@/lib/rules/spells/catalog";
import type { CombatAction, Combatant } from "@/lib/rules/types";

function readySpells(actor: Combatant | null): { id: string; remaining: number }[] {
  if (!actor) return [];
  const grouped = new Map<string, number>();
  for (const spell of actor.spells) {
    grouped.set(spell.id, (grouped.get(spell.id) ?? 0) + spell.remaining);
  }
  return [...grouped]
    .filter(([id, remaining]) => {
      if (actor.spellcasting === "spontaneous") {
        try {
          const level = getSpell(id).level;
          return actor.spellSlots.some((slot) => slot.level === level && slot.remaining > 0);
        } catch {
          return false;
        }
      }
      return remaining > 0;
    })
    .map(([id, remaining]) => ({ id, remaining }));
}

export function ActionBar({
  actor,
  mode,
  spellId,
  legal,
  hint,
  disabled,
  hotkeysEnabled = true,
  onMode,
  onSpell,
  onAction,
}: {
  actor: Combatant | null;
  mode: "move" | "attack" | "cast";
  spellId: string | null;
  legal: CombatAction[];
  hint: string;
  disabled: boolean;
  hotkeysEnabled?: boolean;
  onMode: (mode: "move" | "attack" | "cast") => void;
  onSpell: (id: string) => void;
  onAction: (action: CombatAction) => void;
}) {
  const [spellsOpen, setSpellsOpen] = useState(false);
  const spells = readySpells(actor);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!hotkeysEnabled || disabled || !actor) return;
      const key = event.key.toLowerCase();
      if (key === "m") onMode("move");
      if (key === "a") onMode("attack");
      if (key === "g") {
        onMode("cast");
        setSpellsOpen(true);
      }
      if (key === "d" && legal.some((action) => action.type === "total-defense")) {
        onAction({ type: "total-defense", actorId: actor.id });
      }
      if (key === "enter") onAction({ type: "end-turn", actorId: actor.id });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actor, disabled, hotkeysEnabled, legal, onAction, onMode]);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-40 flex flex-col items-center gap-2">
      <div
        className={`pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#d4a054]/20 bg-[#1a120e]/80 px-3 py-2 shadow-2xl backdrop-blur-md ${
          disabled ? "opacity-55" : ""
        }`}
      >
        {(
          [
            ["move", "Mover", "M"],
            ["attack", "Atacar", "A"],
            ["cast", "Magia", "G"],
          ] as const
        ).map(([id, label, hotkey]) => (
          <button
            key={id}
            type="button"
            disabled={disabled}
            className={`rounded-xl px-3 py-2 text-sm ${mode === id ? "bg-[#c45c26] text-white" : "bg-[#3a2a1c]"}`}
            onClick={() => {
              onMode(id);
              if (id === "cast") setSpellsOpen((value) => !value);
            }}
          >
            {label} <span className="text-[10px] opacity-70">{hotkey}</span>
          </button>
        ))}
        {actor && legal.some((action) => action.type === "rage") && (
          <button
            type="button"
            disabled={disabled}
            className="rounded-xl bg-[#8a2a1c] px-3 py-2 text-sm text-white"
            onClick={() => onAction({ type: "rage", actorId: actor.id })}
          >
            Fúria
          </button>
        )}
        {actor && legal.some((action) => action.type === "smite") && (
          <button
            type="button"
            disabled={disabled}
            className="rounded-xl bg-[#8a2a1c] px-3 py-2 text-sm text-white"
            onClick={() => onAction({ type: "smite", actorId: actor.id })}
          >
            Destruir o Mal
          </button>
        )}
        {actor && legal.some((action) => action.type === "lay-on-hands") && (
          <button
            type="button"
            disabled={disabled}
            className="rounded-xl bg-[#8a2a1c] px-3 py-2 text-sm text-white"
            onClick={() => {
              const choice = legal.find((action) => action.type === "lay-on-hands");
              if (choice) onAction(choice);
            }}
          >
            Cura pelas Mãos
          </button>
        )}
        {actor && legal.some((action) => action.type === "total-defense") && (
          <button
            type="button"
            disabled={disabled}
            className="rounded-xl bg-[#3a2a1c] px-3 py-2 text-sm"
            onClick={() => onAction({ type: "total-defense", actorId: actor.id })}
          >
            Defesa total <span className="text-[10px] opacity-70">D</span>
          </button>
        )}
        {actor && (
          <button
            type="button"
            disabled={disabled}
            className="rounded-xl bg-[#c45c26] px-3 py-2 text-sm text-white"
            onClick={() => onAction({ type: "end-turn", actorId: actor.id })}
          >
            Encerrar turno
          </button>
        )}
        {actor && (
          <div className="flex gap-1 text-[10px] text-[#b9a48a]">
            <span className={actor.usedMove ? "opacity-40" : ""}>Mov</span>
            <span className={actor.usedStandard ? "opacity-40" : ""}>Pad</span>
            <span className={actor.fiveFootStepUsed ? "opacity-40" : ""}>Passo</span>
          </div>
        )}
      </div>
      {spellsOpen && mode === "cast" && (
        <div className="pointer-events-auto w-64 rounded-2xl border border-[#d4a054]/20 bg-[#1a120e]/90 p-2 shadow-2xl">
          {spells.length === 0 && <p className="px-2 py-1 text-xs text-[#b9a48a]">Sem magias prontas.</p>}
          {spells.map((spell) => (
            <button
              key={spell.id}
              type="button"
              className={`block w-full rounded px-2 py-1 text-left text-sm ${
                spellId === spell.id ? "bg-[#c45c26]" : "bg-[#3a2a1c]"
              }`}
              onClick={() => onSpell(spell.id)}
            >
              {getSpell(spell.id).name} · {spell.remaining}
            </button>
          ))}
        </div>
      )}
      <p className="rounded-full bg-[#1a120e]/70 px-3 py-1 text-xs text-[#b9a48a]">{hint}</p>
    </div>
  );
}
