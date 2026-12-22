"use client";

import { useMemo, useState } from "react";
import type { MonsterCatalogEntry, TokenStatus } from "@/lib/data/srd/catalog";
import { MonsterTokenShowcase } from "./MonsterTokenShowcase";

const TOKEN_LABEL: Record<TokenStatus, string> = {
  unique: "Próprio animado",
  generic: "Esqueleto genérico",
  missing: "Sem modelo",
};

function formatCr(cr: number): string {
  if (Math.abs(cr - 1 / 3) < 0.01) return "1/3";
  if (cr === 0.25) return "1/4";
  if (cr === 0.5) return "1/2";
  if (cr === 1 / 6) return "1/6";
  if (cr === 0.125) return "1/8";
  return String(cr);
}

export function MonsterCatalog({ entries }: { entries: MonsterCatalogEntry[] }) {
  const [query, setQuery] = useState("");
  const [token, setToken] = useState<"all" | TokenStatus>("all");
  const [maxCr, setMaxCr] = useState("all");

  const types = useMemo(
    () => [...new Set(entries.map((entry) => entry.typeLabel))].sort(),
    [entries],
  );
  const [type, setType] = useState("all");

  const filtered = entries.filter((entry) => {
    const matchesQuery = entry.name.toLowerCase().includes(query.trim().toLowerCase());
    const matchesToken = token === "all" || entry.token === token;
    const matchesType = type === "all" || entry.typeLabel === type;
    const matchesCr = maxCr === "all" || entry.cr <= Number(maxCr);
    return matchesQuery && matchesToken && matchesType && matchesCr;
  });

  const unique = entries.filter((entry) => entry.token === "unique").length;
  const generic = entries.filter((entry) => entry.token === "generic").length;
  const missing = entries.filter((entry) => entry.token === "missing").length;

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <h1 className="text-3xl text-[#d4a054]">Monstros</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#b9a48a]">
        Catálogo do SRD 3.5 usado pela arena. Os tokens ainda usam o esqueleto
        genérico até cada criatura ganhar um modelo próprio.
      </p>
      <p className="mt-3 text-sm text-[#d4a054]">
        {entries.length} monstros · {unique} próprios · {generic} genéricos · {missing} sem modelo
      </p>
      <MonsterTokenShowcase />
      <div className="mt-6 grid gap-3 md:grid-cols-4">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar nome"
          className="rounded-xl border border-[#3a2a1c] bg-[#221812] px-3 py-2 text-sm"
        />
        <select
          value={type}
          onChange={(event) => setType(event.target.value)}
          className="rounded-xl border border-[#3a2a1c] bg-[#221812] px-3 py-2 text-sm"
        >
          <option value="all">Todos os tipos</option>
          {types.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select
          value={maxCr}
          onChange={(event) => setMaxCr(event.target.value)}
          className="rounded-xl border border-[#3a2a1c] bg-[#221812] px-3 py-2 text-sm"
        >
          <option value="all">Qualquer ND</option>
          <option value="1">ND até 1</option>
          <option value="4">ND até 4</option>
          <option value="8">ND até 8</option>
          <option value="12">ND até 12</option>
        </select>
        <select
          value={token}
          onChange={(event) => setToken(event.target.value as "all" | TokenStatus)}
          className="rounded-xl border border-[#3a2a1c] bg-[#221812] px-3 py-2 text-sm"
        >
          <option value="all">Qualquer token</option>
          <option value="unique">Próprio animado</option>
          <option value="generic">Esqueleto genérico</option>
          <option value="missing">Sem modelo</option>
        </select>
      </div>
      <p className="mt-4 text-sm text-[#b9a48a]">{filtered.length} resultados</p>
      <div className="mt-3 overflow-x-auto rounded-2xl border border-[#3a2a1c]">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-[#221812] text-[#d4a054]">
            <tr>
              <th className="px-4 py-3 font-medium">Nome</th>
              <th className="px-4 py-3 font-medium">ND</th>
              <th className="px-4 py-3 font-medium">Tipo</th>
              <th className="px-4 py-3 font-medium">Tamanho</th>
              <th className="px-4 py-3 font-medium">PV</th>
              <th className="px-4 py-3 font-medium">Token</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((entry) => (
              <tr key={entry.id} className="border-t border-[#3a2a1c]">
                <td className="px-4 py-2">{entry.name}</td>
                <td className="px-4 py-2">{formatCr(entry.cr)}</td>
                <td className="px-4 py-2">{entry.typeLabel}</td>
                <td className="px-4 py-2">{entry.size}</td>
                <td className="px-4 py-2">{entry.hp}</td>
                <td className="px-4 py-2">{TOKEN_LABEL[entry.token]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-6 text-xs leading-5 text-[#8d7a64]">
        Este catálogo usa Open Game Content do System Reference Document 3.5,
        sob a Open Game License v1.0a. Product Identity como beholder e mind
        flayer não entra no SRD.
      </p>
    </main>
  );
}
