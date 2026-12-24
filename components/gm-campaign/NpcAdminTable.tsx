"use client";

import { useEffect, useRef, useState } from "react";
import type {
  GmLocation,
  GmNpc,
  GmNpcAttitude,
  GmNpcStatus,
} from "@/lib/game/gm-campaign/organizer";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import { describeCreatureClassLevel } from "./CreatureSheetView";
import type { NpcDrawerTab } from "./NpcDetailDrawer";
import { NpcPortraitAvatar } from "./NpcPortraitAvatar";

export type NpcSortField = "name" | "level" | "status" | "attitude";
export type NpcSortDirection = "asc" | "desc";

const ATTITUDE_META: Record<
  GmNpcAttitude,
  { label: string; symbol: string; className: string }
> = {
  ally: {
    label: "Aliado",
    symbol: "★",
    className: "border-emerald-800/60 bg-emerald-950/45 text-emerald-200",
  },
  friendly: {
    label: "Amigável",
    symbol: "♦",
    className: "border-sky-800/60 bg-sky-950/45 text-sky-200",
  },
  neutral: {
    label: "Neutro",
    symbol: "●",
    className: "border-[#54402d] bg-[#2a1f16] text-[#e3cfb3]",
  },
  suspicious: {
    label: "Desconfiado",
    symbol: "▲",
    className: "border-amber-700/60 bg-amber-950/45 text-amber-200",
  },
  hostile: {
    label: "Hostil",
    symbol: "✖",
    className: "border-red-800/60 bg-red-950/50 text-red-200",
  },
  unknown: {
    label: "Desconhecida",
    symbol: "?",
    className: "border-stone-700/60 bg-stone-900/60 text-stone-300",
  },
};

const STATUS_META: Record<
  GmNpcStatus,
  { label: string; symbol: string; className: string }
> = {
  alive: {
    label: "Vivo",
    symbol: "●",
    className: "border-emerald-900/50 bg-emerald-950/30 text-emerald-200",
  },
  missing: {
    label: "Desaparecido",
    symbol: "◌",
    className: "border-amber-800/60 bg-amber-950/35 text-amber-200",
  },
  dead: {
    label: "Morto",
    symbol: "✝",
    className: "border-red-900/60 bg-red-950/40 text-red-200",
  },
  unknown: {
    label: "Desconhecido",
    symbol: "?",
    className: "border-stone-700/60 bg-stone-900/50 text-stone-300",
  },
};

interface NpcAdminTableProps {
  npcs: GmNpc[];
  locationById: Map<string, GmLocation>;
  creatureById: Map<string, GmCreatureSpec>;
  sortField: NpcSortField;
  sortDirection: NpcSortDirection;
  busy: boolean;
  onToggleSort: (field: NpcSortField) => void;
  onOpenDrawer: (npc: GmNpc, tab: NpcDrawerTab) => void;
  onEditNpc: (npc: GmNpc) => void;
  onToggleArchive: (npc: GmNpc) => void;
  onZoomPortrait: (target: { name: string; titleRole?: string; url: string }) => void;
}

function StoryIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className="h-3.5 w-3.5 shrink-0"
    >
      <path d="M3 3.25A1.25 1.25 0 0 1 4.25 2H13v11.5H4.25A1.25 1.25 0 0 1 3 12.25V3.25Z" />
      <path d="M5.5 5h5M5.5 7.5h5M5.5 10h3" strokeLinecap="round" />
    </svg>
  );
}

function SheetIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className="h-3.5 w-3.5 shrink-0"
    >
      <path d="M8 2 13 4v3.8c0 3.1-2.1 5.3-5 6.2-2.9-.9-5-3.1-5-6.2V4l5-2Z" />
      <path d="M6 8h4M8 6v4" strokeLinecap="round" />
    </svg>
  );
}

function InventoryIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className="h-3.5 w-3.5 shrink-0"
    >
      <path d="M5.5 5V3.8A1.8 1.8 0 0 1 7.3 2h1.4a1.8 1.8 0 0 1 1.8 1.8V5" />
      <rect x="2.5" y="5" width="11" height="8.5" rx="1.8" />
      <path d="M6 8.5h4" strokeLinecap="round" />
    </svg>
  );
}

function MoreIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="currentColor"
      className="h-3.5 w-3.5 shrink-0"
    >
      <circle cx="8" cy="3.5" r="1.25" />
      <circle cx="8" cy="8" r="1.25" />
      <circle cx="8" cy="12.5" r="1.25" />
    </svg>
  );
}

function SortHeaderButton({
  label,
  field,
  activeField,
  direction,
  onToggle,
}: {
  label: string;
  field: NpcSortField;
  activeField: NpcSortField;
  direction: NpcSortDirection;
  onToggle: (field: NpcSortField) => void;
}) {
  const isActive = activeField === field;
  return (
    <button
      type="button"
      onClick={() => onToggle(field)}
      className={`inline-flex items-center gap-1 text-left text-[11px] font-semibold uppercase tracking-wider transition hover:text-[#f0c36a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
        isActive ? "text-[#f0c36a]" : "text-[#a58e74]"
      }`}
    >
      <span>{label}</span>
      <span aria-hidden="true" className="text-[10px]">
        {isActive ? (direction === "asc" ? "↑" : "↓") : "↕"}
      </span>
    </button>
  );
}

export function NpcAdminTable({
  npcs,
  locationById,
  creatureById,
  sortField,
  sortDirection,
  busy,
  onToggleSort,
  onOpenDrawer,
  onEditNpc,
  onToggleArchive,
  onZoomPortrait,
}: NpcAdminTableProps) {
  const [openMenuNpcId, setOpenMenuNpcId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuNpcId) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuNpcId(null);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenMenuNpcId(null);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuNpcId]);

  if (npcs.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-8 text-center text-xs text-[#8f7b65]">
        Nenhum NPC encontrado com os filtros atuais.
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Desktop: tabela densa e consistente */}
      <div className="hidden rounded-2xl border border-[#3a2a1c] bg-[#1c140f] md:block">
        <div className="overflow-x-auto lg:overflow-visible">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#3a2a1c] bg-[#16100c]">
                <th
                  scope="col"
                  aria-sort={
                    sortField === "name"
                      ? sortDirection === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="px-4 py-3"
                >
                  <SortHeaderButton
                    label="Retrato + Nome / título"
                    field="name"
                    activeField={sortField}
                    direction={sortDirection}
                    onToggle={onToggleSort}
                  />
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortField === "level"
                      ? sortDirection === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="px-3 py-3"
                >
                  <SortHeaderButton
                    label="Classe / nível"
                    field="level"
                    activeField={sortField}
                    direction={sortDirection}
                    onToggle={onToggleSort}
                  />
                </th>
                <th
                  scope="col"
                  className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#a58e74]"
                >
                  Facção / local
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortField === "attitude"
                      ? sortDirection === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="px-3 py-3"
                >
                  <SortHeaderButton
                    label="Atitude"
                    field="attitude"
                    activeField={sortField}
                    direction={sortDirection}
                    onToggle={onToggleSort}
                  />
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortField === "status"
                      ? sortDirection === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="px-3 py-3"
                >
                  <SortHeaderButton
                    label="Estado"
                    field="status"
                    activeField={sortField}
                    direction={sortDirection}
                    onToggle={onToggleSort}
                  />
                </th>
                <th
                  scope="col"
                  className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#a58e74]"
                >
                  Visibilidade
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-wider text-[#a58e74]"
                >
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2c2016]">
              {npcs.map((npc, rowIdx) => {
                const loc = npc.locationId ? locationById.get(npc.locationId) ?? null : null;
                const cr = npc.creatureId ? creatureById.get(npc.creatureId) ?? null : null;
                const classInfo = describeCreatureClassLevel(cr);
                const att = ATTITUDE_META[npc.attitude];
                const st = STATUS_META[npc.status];
                const isMenuOpen = openMenuNpcId === npc.id;
                const openMenuUpward = npcs.length > 2 && rowIdx >= npcs.length - 2;

                return (
                  <tr
                    key={npc.id}
                    className={`h-[74px] transition ${
                      npc.archivedAt
                        ? "bg-[#150f0b]/60 opacity-70 hover:bg-[#1b130e]"
                        : "bg-[#1e1510] hover:bg-[#261b14]"
                    }`}
                  >
                    {/* Retrato + Nome / título */}
                    <td className="px-4 py-2.5 align-middle">
                      <div className="flex items-center gap-3">
                        <NpcPortraitAvatar
                          name={npc.name}
                          titleRole={npc.titleRole}
                          thumbUrl={npc.portraitThumbUrl}
                          fullUrl={npc.portraitUrl}
                          size="md"
                          onZoom={onZoomPortrait}
                        />
                        <div className="min-w-0 max-w-[260px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenDrawer(npc, "story")}
                              className="text-left text-[13px] font-semibold leading-snug text-[#f3e6d0] hover:text-[#f0c36a] focus-visible:outline-none focus-visible:underline"
                            >
                              {npc.name}
                            </button>
                            {npc.archivedAt && (
                              <span className="rounded-full bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                                Arquivado
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-[11px] leading-snug text-[#b9a48a]">
                            {npc.titleRole || "Sem título definido"}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Classe / nível */}
                    <td className="px-3 py-2.5 align-middle">
                      {classInfo.hasSheet ? (
                        <div
                          title={classInfo.fullLabel}
                          className="space-y-0.5"
                        >
                          <p className="font-medium leading-snug text-[#e6d5bd]">
                            {classInfo.compactLabel}
                          </p>
                          {classInfo.totalLevel !== null && (
                            <p className="text-[11px] text-[#a58e74]">
                              Nível {classInfo.totalLevel}
                              {classInfo.isMulticlass ? " · Multiclasse" : ""}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span
                          title={classInfo.fullLabel}
                          className="inline-flex items-center rounded-full border border-[#3a2a1c] bg-[#16100c] px-2 py-0.5 text-[11px] text-[#8f7b65]"
                        >
                          Narrativo
                        </span>
                      )}
                    </td>

                    {/* Facção / local */}
                    <td className="px-3 py-2.5 align-middle">
                      {npc.faction || loc ? (
                        <div className="max-w-[190px] space-y-0.5">
                          <p className="truncate font-medium text-[#d6c3a9]">
                            {npc.faction || "—"}
                          </p>
                          {loc && (
                            <p className="truncate text-[11px] text-[#8f7b65]">
                              {loc.name}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-[#786552]">—</span>
                      )}
                    </td>

                    {/* Atitude */}
                    <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${att.className}`}
                      >
                        <span aria-hidden="true" className="text-[10px]">
                          {att.symbol}
                        </span>
                        {att.label}
                      </span>
                    </td>

                    {/* Estado */}
                    <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.className}`}
                      >
                        <span aria-hidden="true" className="text-[10px]">
                          {st.symbol}
                        </span>
                        {st.label}
                      </span>
                    </td>

                    {/* Visibilidade */}
                    <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                      {npc.visibility === "public" ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-800/60 bg-emerald-950/35 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                          <span aria-hidden="true">◎</span>
                          Público
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-purple-800/60 bg-purple-950/50 px-2 py-0.5 text-[11px] font-medium text-purple-200">
                          <span aria-hidden="true">◈</span>
                          Só GM
                        </span>
                      )}
                    </td>

                    {/* Ações rápidas + menu secundário */}
                    <td className="whitespace-nowrap px-4 py-2.5 text-right align-middle">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenDrawer(npc, "story")}
                          aria-label={`Abrir história de ${npc.name}`}
                          title="História, objetivos e segredos"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-[11px] font-medium text-[#d6c3a9] transition hover:border-[#d4a054]/70 hover:text-[#f0c36a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                        >
                          <StoryIcon />
                          <span>História</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenDrawer(npc, "sheet")}
                          aria-label={
                            cr
                              ? `Abrir ficha combatente de ${npc.name}`
                              : `Vincular ou criar ficha para ${npc.name}`
                          }
                          title={
                            cr
                              ? `Abrir ficha vinculada: ${cr.name}`
                              : "Sem ficha vinculada — clique para vincular ou criar"
                          }
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
                            cr
                              ? "border-emerald-800/60 bg-emerald-950/30 text-emerald-200 hover:border-emerald-500/70 hover:bg-emerald-950/55"
                              : "border-dashed border-[#493727] bg-[#16100c] text-[#9b866e] hover:border-[#d4a054]/70 hover:text-[#f0c36a]"
                          }`}
                        >
                          <SheetIcon />
                          <span>Ficha</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenDrawer(npc, "inventory")}
                          aria-label={`Abrir inventário de ${npc.name}`}
                          title="Equipamento da ficha e notas narrativas"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-[11px] font-medium text-[#d6c3a9] transition hover:border-[#d4a054]/70 hover:text-[#f0c36a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                        >
                          <InventoryIcon />
                          <span>Inventário</span>
                        </button>

                        <div
                          className="relative"
                          ref={isMenuOpen ? menuContainerRef : null}
                        >
                          <button
                            type="button"
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            aria-label={`Mais ações para ${npc.name}`}
                            title="Editar ou arquivar"
                            onClick={() =>
                              setOpenMenuNpcId(isMenuOpen ? null : npc.id)
                            }
                            className="inline-flex items-center justify-center rounded-lg border border-[#3a2a1c] bg-[#16100c] p-1.5 text-[#b9a48a] transition hover:border-[#d4a054]/70 hover:text-[#f3e6d0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                          >
                            <MoreIcon />
                          </button>

                          {isMenuOpen && (
                            <div
                              role="menu"
                              aria-label={`Menu secundário de ${npc.name}`}
                              className={`absolute right-0 z-30 w-36 overflow-hidden rounded-xl border border-[#4a3624] bg-[#1a120e] py-1 text-left shadow-xl ${
                                openMenuUpward ? "bottom-full mb-1" : "mt-1"
                              }`}
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuNpcId(null);
                                  onEditNpc(npc);
                                }}
                                className="flex w-full items-center px-3 py-2 text-xs text-[#f3e6d0] hover:bg-[#2a1d14]"
                              >
                                Editar NPC
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                disabled={busy}
                                onClick={() => {
                                  setOpenMenuNpcId(null);
                                  onToggleArchive(npc);
                                }}
                                className={`flex w-full items-center px-3 py-2 text-xs disabled:opacity-50 ${
                                  npc.archivedAt
                                    ? "text-emerald-300 hover:bg-emerald-950/40"
                                    : "text-red-300 hover:bg-red-950/40"
                                }`}
                              >
                                {npc.archivedAt ? "Restaurar NPC" : "Arquivar NPC"}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile: lista compacta sem scroll horizontal obrigatório */}
      <div className="space-y-2.5 md:hidden">
        {npcs.map((npc) => {
          const loc = npc.locationId ? locationById.get(npc.locationId) ?? null : null;
          const cr = npc.creatureId ? creatureById.get(npc.creatureId) ?? null : null;
          const classInfo = describeCreatureClassLevel(cr);
          const att = ATTITUDE_META[npc.attitude];
          const st = STATUS_META[npc.status];

          return (
            <article
              key={npc.id}
              className={`space-y-3 rounded-2xl border p-3.5 text-xs ${
                npc.archivedAt
                  ? "border-stone-800 bg-[#16100c]/60 opacity-75"
                  : "border-[#3a2a1c] bg-[#201610]"
              }`}
            >
              <div className="flex items-start gap-3">
                <NpcPortraitAvatar
                  name={npc.name}
                  titleRole={npc.titleRole}
                  thumbUrl={npc.portraitThumbUrl}
                  fullUrl={npc.portraitUrl}
                  size="md"
                  onZoom={onZoomPortrait}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="text-sm font-semibold leading-snug text-[#f3e6d0]">
                      {npc.name}
                    </h4>
                    {npc.archivedAt && (
                      <span className="rounded-full bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                        Arquivado
                      </span>
                    )}
                  </div>
                  {npc.titleRole && (
                    <p className="text-[11px] text-[#b9a48a]">{npc.titleRole}</p>
                  )}
                  <p className="text-[11px] text-[#8f7b65]">
                    {[
                      classInfo.hasSheet ? classInfo.compactLabel : "Narrativo",
                      npc.faction || null,
                      loc?.name || null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${att.className}`}
                >
                  <span aria-hidden="true">{att.symbol}</span>
                  {att.label}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${st.className}`}
                >
                  <span aria-hidden="true">{st.symbol}</span>
                  {st.label}
                </span>
                {npc.visibility === "public" ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-800/60 bg-emerald-950/35 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                    ◎ Público
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-purple-800/60 bg-purple-950/50 px-2 py-0.5 text-[10px] font-medium text-purple-200">
                    ◈ Só GM
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-[#2f2218] pt-2.5">
                <button
                  type="button"
                  onClick={() => onOpenDrawer(npc, "story")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-[11px] font-medium text-[#d6c3a9]"
                >
                  <StoryIcon />
                  História
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDrawer(npc, "sheet")}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                    cr
                      ? "border-emerald-800/60 bg-emerald-950/30 text-emerald-200"
                      : "border-dashed border-[#493727] bg-[#16100c] text-[#9b866e]"
                  }`}
                >
                  <SheetIcon />
                  Ficha
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDrawer(npc, "inventory")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-[11px] font-medium text-[#d6c3a9]"
                >
                  <InventoryIcon />
                  Inventário
                </button>
                <button
                  type="button"
                  onClick={() => onEditNpc(npc)}
                  className="ml-auto rounded-lg border border-[#3a2a1c] px-2.5 py-1.5 text-[11px] text-[#b9a48a]"
                >
                  Editar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onToggleArchive(npc)}
                  className="rounded-lg border border-[#3a2a1c] px-2.5 py-1.5 text-[11px] text-[#b9a48a] disabled:opacity-50"
                >
                  {npc.archivedAt ? "Restaurar" : "Arquivar"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
