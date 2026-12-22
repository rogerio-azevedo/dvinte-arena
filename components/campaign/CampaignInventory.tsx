"use client";

import { useState } from "react";
import { getCatalogItem } from "@/lib/data/srd";
import { compareItem, equippedItem, itemSlotLabel } from "@/lib/game/inventory";
import { summarizeBuild } from "@/lib/game/build-character";
import type { CampaignEquipmentCommand } from "@/lib/campaign/journey";
import type { CharacterBuild, EquipSlot } from "@/lib/rules/types";

const slots: EquipSlot[] = ["weapon", "weapon2", "armor", "shield", "head", "neck", "shoulders", "arms", "hands", "ring1", "ring2", "feet"];

export function CampaignInventory({ party, onChange }: {
  party: CharacterBuild[];
  onChange: (heroId: string, command: CampaignEquipmentCommand) => void;
}) {
  const [selectedId, setSelectedId] = useState(party[0]?.id);
  const hero = party.find((item) => item.id === selectedId) ?? party[0];
  if (!hero) return null;
  const summary = summarizeBuild(hero);
  const itemCounts = new Map<string, number>();
  for (const id of hero.bag ?? []) itemCounts.set(id, (itemCounts.get(id) ?? 0) + 1);
  return (
    <details className="rounded-2xl border border-[#d4a054]/30 bg-[#1a120e] p-4 text-[#e6d7be]">
      <summary className="cursor-pointer font-semibold text-[#d4a054]">Inventário e equipamento do grupo</summary>
      <p className="mt-2 text-xs text-[#b9a48a]">Entre encontros. XP, itens e equipamento ficam apenas nesta campanha, sem modificar a ficha original.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {party.map((item) => <button key={item.id} type="button" aria-pressed={hero.id === item.id}
          className="rounded-full border border-[#57402a] px-3 py-1 text-xs aria-pressed:bg-[#c45c26] aria-pressed:text-white"
          onClick={() => setSelectedId(item.id)}>{item.name}</button>)}
      </div>
      <p className="mt-4 text-sm text-[#f3e6d0]">Nível {hero.level} · XP {hero.xp} · CA {summary.ac} · {summary.weaponLabel}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <section className="rounded-xl border border-[#3a2a1c] p-3">
          <h3 className="font-medium text-[#d4a054]">Equipado</h3>
          <ul className="mt-2 space-y-1 text-xs">
            {slots.map((slot) => {
              const item = equippedItem(hero, slot);
              return <li key={slot} className="flex items-center justify-between gap-2">
                <span>{itemSlotLabel(slot)}: {item?.name ?? "—"}</span>
                {item && slot !== "weapon" && <button type="button" className="rounded border border-[#57402a] px-2 py-1 text-[#d4a054]"
                  onClick={() => onChange(hero.id, { action: "unequip", slot })}>Retirar</button>}
              </li>;
            })}
          </ul>
        </section>
        <section className="rounded-xl border border-[#3a2a1c] p-3">
          <h3 className="font-medium text-[#d4a054]">Mochila</h3>
          {itemCounts.size === 0 && <p className="mt-2 text-xs text-[#b9a48a]">Mochila vazia.</p>}
          <ul className="mt-2 space-y-2 text-xs">
            {[...itemCounts].map(([id, count]) => {
              const item = getCatalogItem(id);
              if (!item) return <li key={id}>{id} ×{count}</li>;
              const comparison = item.slot === "goods" ? null : compareItem(hero, id);
              return <li key={id} className="rounded border border-[#3a2a1c] p-2">
                <p>{item.name} ×{count}</p>
                {comparison && !comparison.ok && <p className="mt-1 text-[#e08a7a]">{comparison.error}</p>}
                {comparison?.ok && <>
                  <p className="mt-1 text-[#b9a48a]">CA {comparison.ac.from} → {comparison.ac.to} · Ataque {comparison.attack.from} → {comparison.attack.to}</p>
                  <button type="button" className="mt-1 rounded bg-[#c45c26] px-2 py-1 text-white"
                    onClick={() => onChange(hero.id, { action: "equip", itemId: id })}>Equipar {item.name}</button>
                </>}
                {item.slot === "weapon" && compareItem(hero, id, "weapon2").ok && <button type="button" className="ml-1 mt-1 rounded border border-[#57402a] px-2 py-1 text-[#d4a054]"
                  onClick={() => onChange(hero.id, { action: "equip", itemId: id, slot: "weapon2" })}>Equipar na bainha</button>}
                {item.slot === "goods" && <p className="mt-1 text-[#b9a48a]">Item da mochila.</p>}
              </li>;
            })}
          </ul>
        </section>
      </div>
    </details>
  );
}
