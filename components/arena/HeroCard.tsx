"use client";

import { publicAc } from "@/lib/rules/combat/engine";
import type { Combatant } from "@/lib/rules/types";

export function HeroCard({ actor }: { actor: Combatant | null }) {
  if (!actor || actor.team !== "party") return null;
  const attack = actor.attacks[0];
  const slots = actor.spellSlots.filter((slot) => slot.max > 0);

  return (
    <div className="pointer-events-none absolute bottom-24 left-4 z-30 w-56 rounded-2xl border border-[#d4a054]/20 bg-[#1a120e]/70 p-3 shadow-2xl backdrop-blur-md">
      <p className="text-sm font-semibold text-[#d4a054]">{actor.name}</p>
      <p className="mt-1 text-xs text-[#b9a48a]">
        PV {actor.hp}/{actor.maxHp} · CA {publicAc(actor)}
      </p>
      {attack && (
        <p className="mt-1 text-xs text-[#f3e6d0]">
          {attack.name} · {attack.damage}
          {attack.damageBonus ? `+${attack.damageBonus}` : ""}
        </p>
      )}
      {slots.length > 0 && (
        <p className="mt-1 text-xs text-[#b9a48a]">
          Magias {slots.map((slot) => `${slot.remaining}/${slot.max}`).join(" · ")}
        </p>
      )}
    </div>
  );
}

export function HeroLine({ hero }: { hero: Combatant }) {
  const slots = hero.spellSlots.filter((slot) => slot.max > 0);
  return (
    <div className="flex items-center gap-3 px-3 pt-2 text-xs text-[#b9a48a]">
      <p className="min-w-0 truncate text-sm font-semibold text-[#d4a054]">{hero.name}</p>
      <p className="shrink-0 text-sm text-[#f3e6d0]">
        PV {hero.hp}/{hero.maxHp}
      </p>
      <p className="shrink-0">CA {publicAc(hero)}</p>
      {slots.length > 0 && (
        <p className="min-w-0 truncate">Magias {slots.map((slot) => `${slot.remaining}/${slot.max}`).join(" · ")}</p>
      )}
    </div>
  );
}
