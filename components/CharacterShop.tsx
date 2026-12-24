"use client";

import { useMemo, useState } from "react";
import { useCompendium } from "@/components/compendium/CompendiumContext";
import { getCatalogItem, listCatalogItems, type CatalogItem } from "@/lib/data/srd";
import { budgetCp, formatCp, ownedIds, priceCp, shopItems, spentCp } from "@/lib/game/shop";

type Tab = "weapon" | "armor" | "shield" | "magic" | "goods";

const TABS: { id: Tab; label: string }[] = [
  { id: "weapon", label: "Armas" },
  { id: "armor", label: "Armaduras" },
  { id: "shield", label: "Escudos" },
  { id: "magic", label: "Mágicos" },
  { id: "goods", label: "Aventura" },
];

function tabOf(item: CatalogItem): Tab {
  if (item.slot === "goods") return "goods";
  if (item.magical || item.id.startsWith("plus") || item.id.startsWith("mw-")) return "magic";
  if (item.slot === "weapon" || item.slot === "armor" || item.slot === "shield") return item.slot;
  return "magic";
}

export function CharacterShop({
  classId,
  level,
  weaponId,
  armorId,
  shieldId,
  bag,
  extraWeaponProficiencies,
  onChange,
}: {
  classId: string;
  level: number;
  weaponId: string;
  armorId: string | null;
  shieldId: string | null;
  bag: string[];
  extraWeaponProficiencies?: readonly string[];
  onChange: (next: { weaponId: string; armorId: string | null; shieldId: string | null; bag: string[] }) => void;
}) {
  const { openEntry } = useCompendium();
  const [tab, setTab] = useState<Tab>("weapon");
  const [query, setQuery] = useState("");
  const [showAllProficiencies, setShowAllProficiencies] = useState(false);
  const budget = budgetCp(classId, level);
  const owned = ownedIds({ weaponId, armorId, shieldId, bag });
  const spent = spentCp(owned);
  const left = budget - spent;
  const proficientIds = useMemo(
    () => new Set(shopItems(classId, extraWeaponProficiencies).map((i) => i.id)),
    [classId, extraWeaponProficiencies],
  );
  const items = useMemo(() => {
    const base = showAllProficiencies
      ? listCatalogItems()
      : shopItems(classId, extraWeaponProficiencies);
    const q = query.trim().toLowerCase();
    return base.filter((item) => {
      if (tabOf(item) !== tab) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.summary.toLowerCase().includes(q);
    });
  }, [classId, extraWeaponProficiencies, tab, query, showAllProficiencies]);

  function buy(item: CatalogItem) {
    if (priceCp(item.id) > left) return;
    if (item.slot === "weapon" && weaponId) {
      const nextShield = item.twoHanded ? null : shieldId;
      const stored = [weaponId, ...(item.twoHanded && shieldId ? [shieldId] : [])];
      onChange({ weaponId: item.id, armorId, shieldId: nextShield, bag: [...bag, ...stored] });
      return;
    }
    if (item.slot === "armor" && !armorId) {
      onChange({ weaponId, armorId: item.id, shieldId, bag });
      return;
    }
    if (item.slot === "shield") {
      const weapon = getCatalogItem(weaponId);
      if (weapon?.twoHanded || shieldId) {
        onChange({ weaponId, armorId, shieldId, bag: [...bag, item.id] });
        return;
      }
      onChange({ weaponId, armorId, shieldId: item.id, bag });
      return;
    }
    onChange({ weaponId, armorId, shieldId, bag: [...bag, item.id] });
  }

  function sell(itemId: string, where: "weapon" | "armor" | "shield" | "bag") {
    if (where === "weapon") return;
    if (where === "armor") onChange({ weaponId, armorId: null, shieldId, bag });
    else if (where === "shield") onChange({ weaponId, armorId, shieldId: null, bag });
    else {
      const index = bag.indexOf(itemId);
      onChange({ weaponId, armorId, shieldId, bag: [...bag.slice(0, index), ...bag.slice(index + 1)] });
    }
  }

  function equip(itemId: string) {
    const item = getCatalogItem(itemId);
    if (!item) return;
    const nextBag = bag.filter((id, index) => index !== bag.indexOf(itemId));
    if (item.slot === "weapon") {
      onChange({ weaponId: item.id, armorId, shieldId: item.twoHanded ? null : shieldId, bag: [...nextBag, weaponId, ...(item.twoHanded && shieldId ? [shieldId] : [])] });
    } else if (item.slot === "armor") {
      onChange({ weaponId, armorId: item.id, shieldId, bag: armorId ? [...nextBag, armorId] : nextBag });
    } else if (item.slot === "shield") {
      const weapon = getCatalogItem(weaponId);
      if (weapon?.twoHanded) return;
      onChange({ weaponId, armorId, shieldId: item.id, bag: shieldId ? [...nextBag, shieldId] : nextBag });
    }
  }

  return (
    <div className="grid gap-4">
      <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-[#b9a48a]">Dinheiro</span>
          <strong className={left < 0 ? "text-red-400" : "text-[#f3e6d0]"}>{formatCp(left)}</strong>
        </div>
        <p className="mt-1 text-xs text-[#b9a48a]">
          Orçamento {formatCp(budget)} · gasto {formatCp(spent)}
        </p>
      </div>

      <div>
        <p className="mb-2 text-sm text-[#d4a054]">Com você</p>
        <ul className="space-y-2">
          {[
            { id: weaponId, where: "weapon" as const, label: "Na mão" },
            ...(armorId ? [{ id: armorId, where: "armor" as const, label: "Vestida" }] : []),
            ...(shieldId ? [{ id: shieldId, where: "shield" as const, label: "No braço" }] : []),
            ...bag.map((id) => ({ id, where: "bag" as const, label: "Mochila" })),
          ].map((row, index) => {
            const item = getCatalogItem(row.id);
            return (
              <li key={`${row.id}-${index}`} className="flex items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2">
                <div>
                  <div className="text-sm text-[#f0e2c0]">{item?.name ?? row.id}</div>
                  <div className="text-xs text-[#b9a48a]">
                    {row.label} · {formatCp(priceCp(row.id))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Consultar ${item?.name ?? row.id} no compêndio`}
                    title="Ver detalhes completos no Compêndio"
                    onClick={() => openEntry(row.id)}
                    className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#d4a054]"
                  >
                    ⓘ
                  </button>
                  {row.where === "bag" && item && (item.slot === "weapon" || item.slot === "armor" || item.slot === "shield") && (
                    <button type="button" className="text-xs text-[#d4a054]" onClick={() => equip(row.id)}>
                      Equipar
                    </button>
                  )}
                  {row.where !== "weapon" && (
                    <button type="button" className="text-xs text-[#c45c26]" onClick={() => sell(row.id, row.where)}>
                      Devolver
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`rounded-full px-3 py-1 text-xs ${tab === item.id ? "bg-[#c45c26] text-white" : "border border-[#3a2a1c] text-[#b9a48a]"}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Buscar equipamento na loja inicial"
          placeholder="Buscar item por nome ou efeito..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-[12rem] flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-xs text-[#f3e6d0] placeholder:text-[#7a6855]"
        />
        <label className="flex items-center gap-1.5 text-xs text-[#b9a48a]">
          <input
            type="checkbox"
            checked={showAllProficiencies}
            onChange={(e) => setShowAllProficiencies(e.target.checked)}
          />
          Mostrar itens fora da proficiência
        </label>
      </div>

      <div className="grid max-h-[28rem] gap-2 overflow-auto sm:grid-cols-2">
        {items.map((item) => {
          const cost = priceCp(item.id);
          const proficient = proficientIds.has(item.id);
          return (
            <div
              key={item.id}
              className="flex items-stretch rounded-xl border border-[#3a2a1c] bg-[#140f0c]"
            >
              <button
                type="button"
                disabled={cost > left}
                className="flex-1 px-3 py-3 text-left disabled:opacity-40"
                onClick={() => buy(item)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-[#f0e2c0]">
                    {item.name}
                    {!proficient && (
                      <span className="ml-1.5 rounded-full bg-amber-950/60 px-1.5 py-0.5 text-[10px] text-amber-200">
                        sem prof.
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-[#d4a054]">{formatCp(cost)}</span>
                </div>
                <div className="mt-1 text-xs text-[#b9a48a]">{item.summary}</div>
              </button>
              <button
                type="button"
                aria-label={`Consultar ${item.name} no compêndio`}
                title="Consultar regra no Compêndio"
                onClick={() => openEntry(item.id)}
                className="border-l border-[#2a1f16] px-2.5 text-xs text-[#b9a48a] hover:text-[#d4a054]"
              >
                ⓘ
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
