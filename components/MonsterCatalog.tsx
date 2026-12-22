"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { MonsterCatalogEntry, TokenStatus } from "@/lib/data/srd/catalog";
import type { CatalogSupportStatus } from "@/lib/rules/types";
import { ABILITIES, formatSigned, formatSpeed } from "@/lib/game/labels";
import { CODEX_DRAGON, OPUS_DRAGON, RED_DRAGON_MONSTER_IDS } from "@/lib/minis/kaykit";
import { sizeSpec } from "@/lib/minis/manifest";
import { abilityModifier, SIZE_AC_MOD } from "@/lib/rules/character";
import { MonsterTokenPreview } from "./MonsterTokenPreview";
import { MonsterTokenShowcase } from "./MonsterTokenShowcase";

const DragonComparison = dynamic(() => import("./DragonComparison"));

const TOKEN_LABEL: Record<TokenStatus, string> = {
  unique: "Próprio animado",
  generic: "Esqueleto genérico",
  missing: "Sem modelo",
};

const SUPPORT_STYLE: Record<CatalogSupportStatus, string> = {
  executable: "border-emerald-700/70 bg-emerald-950/70 text-emerald-200",
  partial: "border-amber-700/70 bg-amber-950/70 text-amber-200",
  pending: "border-[#4a3a2a] bg-[#221812] text-[#b9a48a]",
};

const SUPPORT_SHORT: Record<CatalogSupportStatus, string> = {
  executable: "Executável",
  partial: "Parcial",
  pending: "Em implementação",
};

const RED_DRAGON_ID_SET = new Set<string>(RED_DRAGON_MONSTER_IDS);

function formatCr(cr: number): string {
  if (Math.abs(cr - 1 / 3) < 0.01) return "1/3";
  if (cr === 0.25) return "1/4";
  if (cr === 0.5) return "1/2";
  if (cr === 1 / 6) return "1/6";
  if (cr === 0.125) return "1/8";
  return String(cr);
}

function defaultSelectedId(entries: MonsterCatalogEntry[]): string {
  const adultRed = entries.find((entry) => entry.id === "red-dragon-adult");
  if (adultRed) return adultRed.id;
  const firstUnique = entries.find((entry) => entry.token === "unique");
  return firstUnique?.id ?? entries[0]?.id ?? "";
}

export function MonsterCatalog({ entries }: { entries: MonsterCatalogEntry[] }) {
  const [query, setQuery] = useState("");
  const [token, setToken] = useState<"all" | TokenStatus>("all");
  const [maxCr, setMaxCr] = useState("all");
  const [type, setType] = useState("all");
  const [dragonModel, setDragonModel] = useState<"Neon" | "Codex" | "Opus">("Neon");
  const [comparing, setComparing] = useState(false);
  const [selectedId, setSelectedId] = useState(() => defaultSelectedId(entries));

  const types = useMemo(
    () => [...new Set(entries.map((entry) => entry.typeLabel))].sort(),
    [entries],
  );

  const redDragons = useMemo(() => {
    const order = new Map<string, number>(RED_DRAGON_MONSTER_IDS.map((id, i) => [id, i]));
    return entries
      .filter((entry) => RED_DRAGON_ID_SET.has(entry.id))
      .sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  }, [entries]);

  const selected = useMemo(
    () => entries.find((entry) => entry.id === selectedId) ?? entries[0] ?? null,
    [entries, selectedId],
  );

  const filtered = entries.filter((entry) => {
    const q = query.trim().toLowerCase();
    const spec = sizeSpec(entry.size);
    const matchesQuery =
      !q ||
      entry.name.toLowerCase().includes(q) ||
      entry.id.toLowerCase().includes(q) ||
      spec.labelPt.toLowerCase().includes(q);
    const matchesToken = token === "all" || entry.token === token;
    const matchesType = type === "all" || entry.typeLabel === type;
    const matchesCr = maxCr === "all" || entry.cr <= Number(maxCr);
    return matchesQuery && matchesToken && matchesType && matchesCr;
  });

  const unique = entries.filter((entry) => entry.token === "unique").length;
  const generic = entries.filter((entry) => entry.token === "generic").length;
  const missing = entries.filter((entry) => entry.token === "missing").length;

  const selectedSpec = selected ? sizeSpec(selected.size) : null;
  const showingRedDragon = selected ? RED_DRAGON_ID_SET.has(selected.id) : false;

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl text-[#d4a054]">Bestiário</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[#b9a48a]">
            Catálogo do SRD 3.5 usado pela arena. Cada criatura respeita a escala e o espaço de
            grade da ficha; clique em qualquer monstro para inspecionar o token 3D e suas animações.
          </p>
        </div>
        <p className="text-sm text-[#d4a054]">
          {entries.length} monstros · {unique} próprios · {generic} genéricos · {missing} sem modelo
        </p>
      </div>

      {selected && selectedSpec ? (
        <section
          aria-label="Ficha do monstro"
          className="mt-6 grid gap-5 rounded-3xl border border-[#3a2a1c] bg-[#18110c] p-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]"
        >
          <div className="flex min-w-0 flex-col gap-3">
            {showingRedDragon && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div role="group" aria-label="Modelo do dragão" className="flex rounded-xl border border-[#57402a] bg-[#120d09] p-1">
                  {(["Neon", "Codex", "Opus"] as const).map((model) => (
                    <button
                      key={model}
                      type="button"
                      aria-pressed={dragonModel === model}
                      onClick={() => setDragonModel(model)}
                      className="rounded-lg px-4 py-1.5 text-sm font-medium text-[#cbb69a] transition hover:text-[#fff0d6] aria-pressed:bg-[#533519] aria-pressed:text-[#ffda97]"
                    >
                      {model}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setComparing(true)}
                  className="rounded-lg border border-[#97663b] bg-[#402719] px-3 py-2 text-sm text-[#ffda97] transition hover:bg-[#59361f]"
                >
                  Comparar
                </button>
              </div>
            )}
            <MonsterTokenPreview
              monsterId={
                showingRedDragon && dragonModel === "Codex"
                  ? CODEX_DRAGON.id
                  : showingRedDragon && dragonModel === "Opus"
                    ? OPUS_DRAGON.id
                    : selected.id
              }
              name={selected.name}
              size={selected.size}
            />
          </div>

          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-2xl font-semibold text-[#f3e6d0]">{selected.name}</h2>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                      selected.token === "unique"
                        ? "border-[#a67c37] bg-[#362414] text-[#f5cf82]"
                        : "border-[#3a2a1c] bg-[#221812] text-[#b9a48a]"
                    }`}
                  >
                    {TOKEN_LABEL[selected.token]}
                  </span>
                  <span
                    data-testid="monster-support-badge"
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${SUPPORT_STYLE[selected.supportStatus]}`}
                  >
                    {selected.supportLabel}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#b9a48a]">
                  {selected.typeLabel} · ND {formatCr(selected.cr)}
                  {selected.tokenLabel ? ` · Modelo ${selected.tokenLabel}` : ""}
                </p>
              </div>
              <div className="rounded-xl border border-[#4a3522] bg-[#221812] px-3 py-1.5 text-right">
                <div className="text-[11px] uppercase tracking-wider text-[#b9a48a]">Tamanho</div>
                <div className="text-sm font-semibold text-[#f0c36a]">
                  {selectedSpec.labelPt} ({selectedSpec.gridSquares}×{selectedSpec.gridSquares})
                </div>
              </div>
            </div>

            {showingRedDragon && redDragons.length > 0 ? (
              <div className="rounded-2xl border border-[#4a2b1c] bg-[#22140e] p-3">
                <div className="mb-3 text-sm font-medium text-[#e6ae9e]">Idade do dragão</div>
                {comparing && (
                  <DragonComparison dragons={redDragons} initialId={selected.id} onClose={() => setComparing(false)} />
                )}
                <div className="flex flex-wrap gap-1.5">
                  {redDragons.map((dragon) => {
                    const dSpec = sizeSpec(dragon.size);
                    const active = dragon.id === selected.id;
                    const shortAge = dragon.name.replace(/^Dragão vermelho\s+/i, "");
                    return (
                      <button
                        key={dragon.id}
                        type="button"
                        onClick={() => setSelectedId(dragon.id)}
                        className={`rounded-lg border px-2 py-1 text-xs transition ${
                          active
                            ? "border-[#e08a7a] bg-[#4a1c15] text-[#ffe5dc]"
                            : "border-[#3a2a1c] bg-[#1a120d] text-[#cbb69a] hover:border-[#7a4534] hover:text-[#f3e6d0]"
                        }`}
                      >
                        <span className="capitalize">{shortAge}</span>{" "}
                        <span className="text-[10px] opacity-75">
                          ({dSpec.labelPt} {dSpec.gridSquares}×{dSpec.gridSquares})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-xl border border-[#3a2a1c] bg-[#221812] p-2.5">
                <div className="text-[#9b866e]">PV</div>
                <div className="mt-0.5 text-base font-semibold text-[#f3e6d0]">{selected.hp}</div>
              </div>
              <div className="rounded-xl border border-[#3a2a1c] bg-[#221812] p-2.5">
                <div className="text-[#9b866e]">CA</div>
                <div className="mt-0.5 text-base font-semibold text-[#f3e6d0]">{selected.ac}</div>
              </div>
              <div className="rounded-xl border border-[#3a2a1c] bg-[#221812] p-2.5">
                <div className="text-[#9b866e]">Espaço / Alcance</div>
                <div className="mt-0.5 text-sm font-semibold text-[#f3e6d0]">
                  {selectedSpec.spaceLabel} · {formatSpeed(selected.reachFeet)}
                </div>
              </div>
              <div className="rounded-xl border border-[#3a2a1c] bg-[#221812] p-2.5">
                <div className="text-[#9b866e]">Mod. Tamanho</div>
                <div className="mt-0.5 text-base font-semibold text-[#f3e6d0]">
                  {formatSigned(SIZE_AC_MOD[selected.size])}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs sm:grid-cols-6">
              {ABILITIES.map((ability) => {
                const score = selected.abilities[ability.id];
                const mod = abilityModifier(score);
                return (
                  <div
                    key={ability.id}
                    className="rounded-xl border border-[#3a2a1c] bg-[#221812] px-2 py-2 text-center"
                  >
                    <div className="text-[10px] uppercase tracking-wider text-[#9b866e]">
                      {ability.label.slice(0, 3)}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[#f3e6d0]">{score}</div>
                    <div className="text-[11px] text-[#d4a054]">
                      {score > 0 ? formatSigned(mod) : "—"}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-2 rounded-2xl border border-[#3a2a1c] bg-[#201610] p-3 text-xs leading-5 text-[#cbb69a]">
              <div>
                <span className="font-medium text-[#d4a054]">Deslocamento:</span>{" "}
                {selected.speedText ?? formatSpeed(selected.speed)}
              </div>
              <div>
                <span className="font-medium text-[#d4a054]">BBA / Resistências:</span>{" "}
                {formatSigned(selected.bab)} · Fort {formatSigned(selected.saves.fort)} · Ref{" "}
                {formatSigned(selected.saves.ref)} · Von {formatSigned(selected.saves.will)}
                {selected.damageReduction > 0 ? ` · RD ${selected.damageReduction}` : ""}
                {selected.spellResistance > 0 ? ` · RM ${selected.spellResistance}` : ""}
              </div>
              {selected.fullAttackText ? (
                <div>
                  <span className="font-medium text-[#d4a054]">Ataques:</span>{" "}
                  {selected.fullAttackText}
                </div>
              ) : selected.attacks.length > 0 ? (
                <div>
                  <span className="font-medium text-[#d4a054]">Ataques:</span>{" "}
                  {selected.attacks.map((a) => `${a.name} (${a.damage})`).join(", ")}
                </div>
              ) : null}
              {selected.specialAttacksText ? (
                <div>
                  <span className="font-medium text-[#e08a7a]">Ataques especiais:</span>{" "}
                  {selected.specialAttacksText}
                </div>
              ) : null}
              {selected.specialQualitiesText ? (
                <div className="line-clamp-3">
                  <span className="font-medium text-[#d4a054]">Qualidades especiais:</span>{" "}
                  {selected.specialQualitiesText}
                </div>
              ) : null}
              {selected.abilityBadges.length > 0 ? (
                <div className="mt-1 border-t border-[#3a2a1c] pt-2">
                  <div className="mb-1.5 font-medium text-[#d4a054]">Suporte no motor de combate:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {selected.abilityBadges.map((badge) => (
                      <span
                        key={badge.id}
                        title={badge.detail}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${SUPPORT_STYLE[badge.status]}`}
                      >
                        <span>{badge.label}</span>
                        <span className="opacity-75">· {SUPPORT_SHORT[badge.status]}</span>
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      <MonsterTokenShowcase />
      <div className="mt-6 grid gap-3 md:grid-cols-4">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar nome ou tamanho"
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
              <th className="px-4 py-3 font-medium">Suporte</th>
              <th className="px-4 py-3 font-medium">Token</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((entry) => {
              const entrySpec = sizeSpec(entry.size);
              const isSelected = selected?.id === entry.id;
              return (
                <tr
                  key={entry.id}
                  onClick={() => setSelectedId(entry.id)}
                  className={`cursor-pointer border-t border-[#3a2a1c] transition ${
                    isSelected
                      ? "bg-[#312114] text-[#f7e7cc]"
                      : "hover:bg-[#221812]"
                  }`}
                >
                  <td className="px-4 py-2 font-medium">{entry.name}</td>
                  <td className="px-4 py-2">{formatCr(entry.cr)}</td>
                  <td className="px-4 py-2">{entry.typeLabel}</td>
                  <td className="px-4 py-2">
                    {entrySpec.labelPt}{" "}
                    <span className="text-xs text-[#9b866e]">
                      ({entrySpec.gridSquares}×{entrySpec.gridSquares})
                    </span>
                  </td>
                  <td className="px-4 py-2">{entry.hp}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-xs ${SUPPORT_STYLE[entry.supportStatus]}`}
                    >
                      {SUPPORT_SHORT[entry.supportStatus]}
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    <span
                      className={
                        entry.token === "unique" ? "font-medium text-[#f0c36a]" : "text-[#b9a48a]"
                      }
                    >
                      {TOKEN_LABEL[entry.token]}
                    </span>
                  </td>
                </tr>
              );
            })}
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
