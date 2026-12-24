"use client";

import { useEffect, useRef, useState } from "react";
import type { GmNpc } from "@/lib/game/gm-campaign/organizer";
import type { GmCreatureSpec } from "@/lib/game/gm-campaign/types";
import type { CreatureDrawerTab } from "./CreatureDetailDrawer";
import { describeCreatureClassLevel } from "./CreatureSheetView";
import { NpcPortraitAvatar } from "./NpcPortraitAvatar";

export type CreatureSortField = "name" | "power" | "side";
export type CreatureSortDirection = "asc" | "desc";

interface CreatureAdminTableProps {
  creatures: GmCreatureSpec[];
  linkedNpcByCreatureId: Map<string, GmNpc>;
  sortField: CreatureSortField;
  sortDirection: CreatureSortDirection;
  busy: boolean;
  onToggleSort: (field: CreatureSortField) => void;
  onOpenDrawer: (
    creature: GmCreatureSpec,
    tab: CreatureDrawerTab,
    startEditing?: boolean,
  ) => void;
  onOpenNpc?: (npcId: string) => void;
  onDeleteCreature: (creature: GmCreatureSpec, linkedNpc: GmNpc | null) => void;
  onZoomPortrait: (target: { name: string; titleRole?: string; url: string }) => void;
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

function NotesIcon() {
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
  field: CreatureSortField;
  activeField: CreatureSortField;
  direction: CreatureSortDirection;
  onToggle: (field: CreatureSortField) => void;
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

function subtitleForCreature(cr: GmCreatureSpec, linkedNpc: GmNpc | null): string {
  if (linkedNpc?.titleRole) return linkedNpc.titleRole;
  if (cr.monsterOverride) {
    const parts = [
      cr.monsterOverride.hp ? `PV ${cr.monsterOverride.hp}` : null,
      cr.monsterOverride.tacticalProfile ? `IA ${cr.monsterOverride.tacticalProfile}` : null,
      cr.monsterOverride.baseTemplateId,
    ].filter(Boolean);
    return parts.join(" · ");
  }
  if (cr.privateNotes?.trim()) {
    return cr.privateNotes.trim().replace(/\s+/g, " ");
  }
  return cr.kind === "npc-class" ? "Ficha de classe 3.5" : "Monstro SRD customizado";
}

export function CreatureAdminTable({
  creatures,
  linkedNpcByCreatureId,
  sortField,
  sortDirection,
  busy,
  onToggleSort,
  onOpenDrawer,
  onOpenNpc,
  onDeleteCreature,
  onZoomPortrait,
}: CreatureAdminTableProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuId(null);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenMenuId(null);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuId]);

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
                    label="Combatente"
                    field="name"
                    activeField={sortField}
                    direction={sortDirection}
                    onToggle={onToggleSort}
                  />
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortField === "power"
                      ? sortDirection === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="px-3 py-3"
                >
                  <SortHeaderButton
                    label="Classe / ND"
                    field="power"
                    activeField={sortField}
                    direction={sortDirection}
                    onToggle={onToggleSort}
                  />
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortField === "side"
                      ? sortDirection === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="px-3 py-3"
                >
                  <SortHeaderButton
                    label="Lado padrão"
                    field="side"
                    activeField={sortField}
                    direction={sortDirection}
                    onToggle={onToggleSort}
                  />
                </th>
                <th
                  scope="col"
                  className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#a58e74]"
                >
                  Origem / Vínculo
                </th>
                <th
                  scope="col"
                  className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#a58e74]"
                >
                  Rev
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
              {creatures.map((cr, rowIdx) => {
                const linkedNpc = linkedNpcByCreatureId.get(cr.id) ?? null;
                const classInfo = describeCreatureClassLevel(cr);
                const subtitle = subtitleForCreature(cr, linkedNpc);
                const hasNotes = Boolean(cr.privateNotes?.trim());
                const isMenuOpen = openMenuId === cr.id;
                const openMenuUpward =
                  creatures.length > 2 && rowIdx >= creatures.length - 2;

                return (
                  <tr
                    key={cr.id}
                    className="h-[74px] bg-[#1e1510] transition hover:bg-[#261b14]"
                  >
                    {/* Combatente */}
                    <td className="px-4 py-2.5 align-middle">
                      <div className="flex items-center gap-3">
                        {linkedNpc ? (
                          <NpcPortraitAvatar
                            name={linkedNpc.name}
                            titleRole={linkedNpc.titleRole}
                            thumbUrl={linkedNpc.portraitThumbUrl}
                            fullUrl={linkedNpc.portraitUrl}
                            size="md"
                            onZoom={onZoomPortrait}
                          />
                        ) : (
                          <div
                            aria-hidden="true"
                            className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl border border-[#3a2a1c] bg-gradient-to-br from-[#2a1c14] to-[#160f0b] text-base text-[#d4a054]"
                          >
                            {cr.kind === "monster-override" ? "❖" : "⚔"}
                          </div>
                        )}
                        <div className="min-w-0 max-w-[280px]">
                          <button
                            type="button"
                            onClick={() => onOpenDrawer(cr, "sheet", false)}
                            className="text-left text-[13px] font-semibold leading-snug text-[#f3e6d0] hover:text-[#f0c36a] focus-visible:outline-none focus-visible:underline"
                          >
                            {cr.name}
                          </button>
                          <p className="mt-0.5 line-clamp-1 text-[11px] leading-snug text-[#b9a48a]">
                            {subtitle}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Classe / ND */}
                    <td className="px-3 py-2.5 align-middle">
                      <div title={classInfo.fullLabel} className="space-y-0.5">
                        <p className="font-medium leading-snug text-[#e6d5bd]">
                          {classInfo.compactLabel}
                        </p>
                        <p className="text-[11px] text-[#a58e74]">
                          {classInfo.totalLevel !== null
                            ? `Nível ${classInfo.totalLevel}${classInfo.isMulticlass ? " · Multiclasse" : ""}`
                            : "Monstro SRD"}
                        </p>
                      </div>
                    </td>

                    {/* Lado padrão */}
                    <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                      {cr.teamDefault === "party" ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-800/60 bg-emerald-950/45 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                          <span aria-hidden="true">★</span>
                          Aliado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-red-800/60 bg-red-950/50 px-2 py-0.5 text-[11px] font-medium text-red-200">
                          <span aria-hidden="true">⚔</span>
                          Adversário
                        </span>
                      )}
                    </td>

                    {/* Origem / Vínculo */}
                    <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                      {linkedNpc ? (
                        onOpenNpc ? (
                          <button
                            type="button"
                            onClick={() => onOpenNpc(linkedNpc.id)}
                            className="inline-flex items-center gap-1 rounded-full border border-[#d4a054]/45 bg-[#261b12] px-2.5 py-0.5 text-[11px] font-medium text-[#f0c36a] transition hover:border-[#d4a054] hover:bg-[#312217]"
                          >
                            <span>NPC: {linkedNpc.name}</span>
                            <span aria-hidden="true">→</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-[#d4a054]/45 bg-[#261b12] px-2.5 py-0.5 text-[11px] font-medium text-[#f0c36a]">
                            NPC: {linkedNpc.name}
                          </span>
                        )
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-[#3a2a1c] bg-[#16100c] px-2.5 py-0.5 text-[11px] text-[#b9a48a]">
                          {cr.kind === "monster-override"
                            ? "Monstro / Tropa"
                            : "Arquétipo livre"}
                        </span>
                      )}
                    </td>

                    {/* Revisão */}
                    <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                      <span className="rounded-full border border-[#3a2a1c] bg-[#16100c] px-2 py-0.5 text-[10px] tabular-nums text-[#a58e74]">
                        v{cr.revision ?? 1}
                      </span>
                    </td>

                    {/* Ações */}
                    <td className="whitespace-nowrap px-4 py-2.5 text-right align-middle">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenDrawer(cr, "sheet", false)}
                          aria-label={`Abrir ficha de ${cr.name}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-800/60 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200 transition hover:border-emerald-500/70 hover:bg-emerald-950/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                        >
                          <SheetIcon />
                          <span>Ficha</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenDrawer(cr, "notes", false)}
                          aria-label={`Abrir notas de ${cr.name}`}
                          title={
                            hasNotes
                              ? "Ler notas privadas da ficha"
                              : "Sem notas privadas registradas"
                          }
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
                            hasNotes
                              ? "border-purple-800/60 bg-purple-950/35 text-purple-200 hover:border-purple-500/70"
                              : "border-[#3a2a1c] bg-[#16100c] text-[#9b866e] hover:border-[#d4a054]/70 hover:text-[#f0c36a]"
                          }`}
                        >
                          <NotesIcon />
                          <span>Notas</span>
                        </button>

                        <div
                          className="relative"
                          ref={isMenuOpen ? menuContainerRef : null}
                        >
                          <button
                            type="button"
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            aria-label={`Mais ações para ${cr.name}`}
                            onClick={() => setOpenMenuId(isMenuOpen ? null : cr.id)}
                            className="inline-flex items-center justify-center rounded-lg border border-[#3a2a1c] bg-[#16100c] p-1.5 text-[#b9a48a] transition hover:border-[#d4a054]/70 hover:text-[#f3e6d0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                          >
                            <MoreIcon />
                          </button>

                          {isMenuOpen && (
                            <div
                              role="menu"
                              aria-label={`Menu secundário de ${cr.name}`}
                              className={`absolute right-0 z-30 w-40 overflow-hidden rounded-xl border border-[#4a3624] bg-[#1a120e] py-1 text-left shadow-xl ${
                                openMenuUpward ? "bottom-full mb-1" : "mt-1"
                              }`}
                            >
                              {cr.build && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    onOpenDrawer(cr, "sheet", true);
                                  }}
                                  className="flex w-full items-center px-3 py-2 text-xs text-[#f3e6d0] hover:bg-[#2a1d14]"
                                >
                                  Editar ficha
                                </button>
                              )}
                              {linkedNpc && onOpenNpc && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    onOpenNpc(linkedNpc.id);
                                  }}
                                  className="flex w-full items-center px-3 py-2 text-xs text-[#f0c36a] hover:bg-[#2a1d14]"
                                >
                                  Abrir NPC vinculado
                                </button>
                              )}
                              <button
                                type="button"
                                role="menuitem"
                                disabled={busy}
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onDeleteCreature(cr, linkedNpc);
                                }}
                                className="flex w-full items-center px-3 py-2 text-xs text-red-300 hover:bg-red-950/40 disabled:opacity-50"
                              >
                                Remover ficha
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

      {/* Mobile: lista compacta sem scroll horizontal */}
      <div className="space-y-2.5 md:hidden">
        {creatures.map((cr) => {
          const linkedNpc = linkedNpcByCreatureId.get(cr.id) ?? null;
          const classInfo = describeCreatureClassLevel(cr);
          const hasNotes = Boolean(cr.privateNotes?.trim());

          return (
            <article
              key={cr.id}
              className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#201610] p-3.5 text-xs"
            >
              <div className="flex items-start gap-3">
                {linkedNpc ? (
                  <NpcPortraitAvatar
                    name={linkedNpc.name}
                    titleRole={linkedNpc.titleRole}
                    thumbUrl={linkedNpc.portraitThumbUrl}
                    fullUrl={linkedNpc.portraitUrl}
                    size="md"
                    onZoom={onZoomPortrait}
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl border border-[#3a2a1c] bg-gradient-to-br from-[#2a1c14] to-[#160f0b] text-base text-[#d4a054]"
                  >
                    {cr.kind === "monster-override" ? "❖" : "⚔"}
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <h4 className="text-sm font-semibold leading-snug text-[#f3e6d0]">
                    {cr.name}
                  </h4>
                  <p className="text-[11px] text-[#e6d5bd]">{classInfo.compactLabel}</p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                        cr.teamDefault === "party"
                          ? "border-emerald-800/60 bg-emerald-950/45 text-emerald-200"
                          : "border-red-800/60 bg-red-950/50 text-red-200"
                      }`}
                    >
                      {cr.teamDefault === "party" ? "★ Aliado" : "⚔ Adversário"}
                    </span>
                    {linkedNpc ? (
                      <span className="rounded-full border border-[#d4a054]/45 bg-[#261b12] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                        NPC vinculado
                      </span>
                    ) : (
                      <span className="rounded-full border border-[#3a2a1c] bg-[#16100c] px-2 py-0.5 text-[10px] text-[#b9a48a]">
                        {cr.kind === "monster-override" ? "Monstro / Tropa" : "Arquétipo"}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-[#2f2218] pt-2.5">
                <button
                  type="button"
                  onClick={() => onOpenDrawer(cr, "sheet", false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-800/60 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200"
                >
                  <SheetIcon />
                  Ficha
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDrawer(cr, "notes", false)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                    hasNotes
                      ? "border-purple-800/60 bg-purple-950/35 text-purple-200"
                      : "border-[#3a2a1c] bg-[#16100c] text-[#9b866e]"
                  }`}
                >
                  <NotesIcon />
                  Notas
                </button>
                {linkedNpc && onOpenNpc && (
                  <button
                    type="button"
                    onClick={() => onOpenNpc(linkedNpc.id)}
                    className="rounded-lg border border-[#d4a054]/50 px-2.5 py-1.5 text-[11px] text-[#f0c36a]"
                  >
                    NPC →
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDeleteCreature(cr, linkedNpc)}
                  className="ml-auto rounded-lg border border-red-900/50 px-2.5 py-1.5 text-[11px] text-red-300 disabled:opacity-50"
                >
                  Remover
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
