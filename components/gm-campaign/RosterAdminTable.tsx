"use client";

import { useEffect, useRef, useState } from "react";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import type { HeroBindingInviteSummary } from "@/lib/game/gm-campaign/hero-binding";
import type { GmPrestigeAlignmentExceptionSummary } from "@/lib/game/gm-campaign/prestige-alignment-exception";
import type { GmRosterHero } from "@/lib/game/gm-campaign/organizer";
import { isIncompleteLegacyDraft } from "@/lib/rules/legacy-import";
import {
  describeRosterHero,
  type CampaignRosterEntry,
  type RosterDrawerTab,
} from "./RosterHeroDetailDrawer";

export type RosterSortField = "name" | "level" | "status";
export type RosterSortDirection = "asc" | "desc";

interface RosterAdminTableProps {
  entries: CampaignRosterEntry[];
  isGm: boolean;
  heroBindingEnabled?: boolean;
  hasPlayerMembers?: boolean;
  hasEligibleRoster?: boolean;
  pendingInviteByRosterId?: Map<string, HeroBindingInviteSummary>;
  pendingInviteByUserId?: Map<string, HeroBindingInviteSummary>;
  alignmentExceptionsByHeroId?: Map<string, GmPrestigeAlignmentExceptionSummary[]>;
  alignmentExceptionsByRosterId?: Map<string, GmPrestigeAlignmentExceptionSummary[]>;
  highlightedRosterId?: string;
  sortField: RosterSortField;
  sortDirection: RosterSortDirection;
  busy: boolean;
  onToggleSort: (field: RosterSortField) => void;
  onOpenDrawer: (entry: CampaignRosterEntry, tab: RosterDrawerTab, startEditing?: boolean) => void;
  onArchiveRoster: (item: GmRosterHero) => void;
  onBindEntry?: (entry: CampaignRosterEntry) => void;
  onInviteBindEntry?: (entry: CampaignRosterEntry) => void;
  onUnlinkEntry?: (entry: CampaignRosterEntry) => void;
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
  field: RosterSortField;
  activeField: RosterSortField;
  direction: RosterSortDirection;
  onToggle: (field: RosterSortField) => void;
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

function hpColorClass(currentHp: number, maxHp: number | null): string {
  if (currentHp <= 0) return "text-red-300";
  if (maxHp && currentHp <= Math.floor(maxHp * 0.5)) return "text-amber-300";
  return "text-emerald-300";
}

export function RosterAdminTable({
  entries,
  isGm,
  heroBindingEnabled = false,
  hasPlayerMembers = false,
  hasEligibleRoster = false,
  pendingInviteByRosterId,
  pendingInviteByUserId,
  alignmentExceptionsByHeroId,
  alignmentExceptionsByRosterId,
  highlightedRosterId,
  sortField,
  sortDirection,
  busy,
  onToggleSort,
  onOpenDrawer,
  onArchiveRoster,
  onBindEntry,
  onInviteBindEntry,
  onUnlinkEntry,
}: RosterAdminTableProps) {
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuKey) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuKey(null);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenMenuKey(null);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuKey]);

  if (entries.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-7 text-center text-xs text-[#8f7b65]">
        Nenhum personagem encontrado. Gere um convite em Sessões & Grupo ou pré-cadastre o elenco acima.
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Desktop: tabela densa no mesmo padrão dos NPCs */}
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
                    label="Personagem"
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
                    label="Jogador / vínculo"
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
                  PV / CA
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
              {entries.map((entry, rowIdx) => {
                const info = describeRosterHero(entry);
                const nonlethal = Math.max(0, entry.vitals.nonlethalDamage ?? 0);
                const isMenuOpen = openMenuKey === entry.key;
                const openMenuUpward = entries.length > 2 && rowIdx >= entries.length - 2;
                const isHighlighted = Boolean(
                  highlightedRosterId && entry.rosterId === highlightedRosterId,
                );
                const isUnclaimedRoster = Boolean(!entry.isConnected && entry.rosterItem);
                const isConnectedPlayerHero = Boolean(
                  entry.isConnected && entry.heroId && entry.ownerUserId,
                );
                const isIncomplete = Boolean(
                  entry.build && isIncompleteLegacyDraft(entry.build),
                );
                const pendingInvite =
                  (entry.rosterId ? pendingInviteByRosterId?.get(entry.rosterId) : undefined) ??
                  (entry.ownerUserId ? pendingInviteByUserId?.get(entry.ownerUserId) : undefined);
                const entryExceptions = [
                  ...(entry.heroId ? (alignmentExceptionsByHeroId?.get(entry.heroId) ?? []) : []),
                  ...(!entry.heroId && entry.rosterId
                    ? (alignmentExceptionsByRosterId?.get(entry.rosterId) ?? [])
                    : []),
                ];
                const canShowSecondaryMenu = Boolean(
                  isGm &&
                    (entry.rosterItem || (heroBindingEnabled && isConnectedPlayerHero)),
                );

                return (
                  <tr
                    key={entry.key}
                    className={`h-[74px] transition ${
                      isHighlighted
                        ? "bg-[#2a1d14] hover:bg-[#312217]"
                        : "bg-[#1e1510] hover:bg-[#261b14]"
                    }`}
                  >
                    {/* Retrato + Nome + resumo curto */}
                    <td className="px-4 py-2.5 align-middle">
                      <div className="flex items-center gap-3">
                        <CharacterAvatar
                          name={entry.name}
                          portrait={entry.build?.portrait}
                          characterId={entry.heroId ?? entry.rosterId ?? undefined}
                          tokenId={entry.build?.tokenId}
                          size="sm"
                        />
                        <div className="min-w-0 max-w-[300px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenDrawer(entry, "story")}
                              className="text-left text-[13px] font-semibold leading-snug text-[#f3e6d0] hover:text-[#f0c36a] focus-visible:outline-none focus-visible:underline"
                            >
                              {entry.name}
                            </button>
                            {entry.build?.alignment && (
                              <span className="rounded bg-[#2b1f16] px-1.5 py-0.5 text-[10px] font-medium text-[#d4a054]">
                                {entry.build.alignment}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-[11px] leading-snug text-[#b9a48a]">
                            {entry.publicSummary.trim() ||
                              [info.raceName || null, info.compactClassLabel]
                                .filter(Boolean)
                                .join(" · ")}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Classe / nível + raça */}
                    <td className="px-3 py-2.5 align-middle">
                      <div title={info.fullClassLabel} className="space-y-0.5">
                        <p className="font-medium leading-snug text-[#e6d5bd]">
                          {info.compactClassLabel}
                        </p>
                        <p className="text-[11px] text-[#a58e74]">
                          {[
                            info.raceName || null,
                            `Nível ${info.totalLevel}`,
                            info.isMulticlass ? "Multiclasse" : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                    </td>

                    {/* Jogador / status de vínculo */}
                    <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1">
                          {entry.isConnected ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-800/60 bg-emerald-950/45 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                              <span aria-hidden="true" className="text-[10px]">
                                ●
                              </span>
                              Conectado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-700/60 bg-amber-950/45 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                              <span aria-hidden="true" className="text-[10px]">
                                ◌
                              </span>
                              {entry.playerLabel ? "Elenco" : "Pré-cadastrado"}
                            </span>
                          )}
                          {isGm && isIncomplete && (
                            <span className="rounded-full border border-red-700/60 bg-red-950/45 px-1.5 py-0.5 text-[10px] font-medium text-red-200">
                              Incompleta
                            </span>
                          )}
                          {isGm && pendingInvite && (
                            <span className="rounded-full border border-sky-700/60 bg-sky-950/45 px-1.5 py-0.5 text-[10px] font-medium text-sky-200">
                              Convite pendente
                            </span>
                          )}
                          {isGm && entryExceptions.length > 0 && (
                            <span
                              title={entryExceptions
                                .map(
                                  (ex) =>
                                    `${ex.prestigeClassName} (${ex.allowedAlignment}): ${ex.reason}`,
                                )
                                .join(" | ")}
                              className="rounded-full border border-amber-500/70 bg-amber-950/55 px-1.5 py-0.5 text-[10px] font-medium text-amber-200"
                            >
                              Exceção GM: tendência
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#b9a48a]">
                          {entry.playerLabel || "Aguardando jogador"}
                        </p>
                      </div>
                    </td>

                    {/* PV / CA / BBA */}
                    <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                      <div className="space-y-0.5">
                        <p className="font-medium tabular-nums text-[#e6d5bd]">
                          PV{" "}
                          <span
                            className={`font-semibold ${hpColorClass(entry.vitals.currentHp, info.maxHp)}`}
                          >
                            {entry.vitals.currentHp}/{info.maxHp ?? "?"}
                          </span>
                          {nonlethal > 0 && (
                            <span className="ml-1.5 rounded bg-amber-950/60 px-1.5 py-0.5 text-[10px] text-amber-200">
                              NL {nonlethal}
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] tabular-nums text-[#a58e74]">
                          {info.ac !== null && info.bab !== null
                            ? `CA ${info.ac} · BBA +${info.bab}`
                            : entry.vitals.conditions && entry.vitals.conditions.length > 0
                              ? entry.vitals.conditions.join(", ")
                              : "Ficha ativa"}
                        </p>
                      </div>
                    </td>

                    {/* Ações rápidas + menu secundário */}
                    <td className="whitespace-nowrap px-4 py-2.5 text-right align-middle">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenDrawer(entry, "story")}
                          aria-label={`Abrir história e notas de ${entry.name}`}
                          title="Resumo, vínculo e notas do personagem"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-[11px] font-medium text-[#d6c3a9] transition hover:border-[#d4a054]/70 hover:text-[#f0c36a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                        >
                          <StoryIcon />
                          <span>História</span>
                          {isGm && entry.privateNotes?.trim() && (
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full bg-purple-400"
                            />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenDrawer(entry, "sheet")}
                          aria-label={`Abrir ficha de ${entry.name}`}
                          title="Atributos, classes, talentos e perícias"
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
                            entry.build
                              ? "border-emerald-800/60 bg-emerald-950/30 text-emerald-200 hover:border-emerald-500/70 hover:bg-emerald-950/55"
                              : "border-[#3a2a1c] bg-[#16100c] text-[#9b866e] hover:border-[#d4a054]/70 hover:text-[#f0c36a]"
                          }`}
                        >
                          <SheetIcon />
                          <span>Ficha</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenDrawer(entry, "inventory")}
                          aria-label={`Abrir inventário de ${entry.name}`}
                          title="Armas, armadura, itens mágicos e mochila"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-[11px] font-medium text-[#d6c3a9] transition hover:border-[#d4a054]/70 hover:text-[#f0c36a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                        >
                          <InventoryIcon />
                          <span>Inventário</span>
                        </button>

                        {canShowSecondaryMenu && (
                          <div
                            className="relative"
                            ref={isMenuOpen ? menuContainerRef : null}
                          >
                            <button
                              type="button"
                              aria-haspopup="menu"
                              aria-expanded={isMenuOpen}
                              aria-label={`Mais ações para ${entry.name}`}
                              title="Vincular, convidar, editar ou arquivar"
                              onClick={() =>
                                setOpenMenuKey(isMenuOpen ? null : entry.key)
                              }
                              className="inline-flex items-center justify-center rounded-lg border border-[#3a2a1c] bg-[#16100c] p-1.5 text-[#b9a48a] transition hover:border-[#d4a054]/70 hover:text-[#f3e6d0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
                            >
                              <MoreIcon />
                            </button>

                            {isMenuOpen && (
                              <div
                                role="menu"
                                aria-label={`Menu secundário de ${entry.name}`}
                                className={`absolute right-0 z-30 w-52 overflow-hidden rounded-xl border border-[#4a3624] bg-[#1a120e] py-1 text-left shadow-xl ${
                                  openMenuUpward ? "bottom-full mb-1" : "mt-1"
                                }`}
                              >
                                {heroBindingEnabled &&
                                  isUnclaimedRoster &&
                                  hasPlayerMembers &&
                                  onBindEntry && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={busy || isIncomplete}
                                      onClick={() => {
                                        setOpenMenuKey(null);
                                        onBindEntry(entry);
                                      }}
                                      className="flex w-full items-center px-3 py-2 text-xs font-medium text-[#f0c36a] hover:bg-[#2a1d14] disabled:opacity-45"
                                    >
                                      Vincular ficha ao jogador
                                    </button>
                                  )}
                                {heroBindingEnabled &&
                                  isUnclaimedRoster &&
                                  hasPlayerMembers &&
                                  onInviteBindEntry && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={busy || isIncomplete}
                                      onClick={() => {
                                        setOpenMenuKey(null);
                                        onInviteBindEntry(entry);
                                      }}
                                      className="flex w-full items-center px-3 py-2 text-xs text-sky-200 hover:bg-[#2a1d14] disabled:opacity-45"
                                    >
                                      Gerar convite de vinculação
                                    </button>
                                  )}
                                {heroBindingEnabled &&
                                  isConnectedPlayerHero &&
                                  hasEligibleRoster &&
                                  onBindEntry && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenMenuKey(null);
                                        onBindEntry(entry);
                                      }}
                                      className="flex w-full items-center px-3 py-2 text-xs font-medium text-[#f0c36a] hover:bg-[#2a1d14] disabled:opacity-45"
                                    >
                                      Vincular outra ficha
                                    </button>
                                  )}
                                {heroBindingEnabled &&
                                  isConnectedPlayerHero &&
                                  hasEligibleRoster &&
                                  onInviteBindEntry && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenMenuKey(null);
                                        onInviteBindEntry(entry);
                                      }}
                                      className="flex w-full items-center px-3 py-2 text-xs text-sky-200 hover:bg-[#2a1d14] disabled:opacity-45"
                                    >
                                      Gerar convite de vinculação
                                    </button>
                                  )}
                                {heroBindingEnabled &&
                                  isConnectedPlayerHero &&
                                  onUnlinkEntry && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={busy}
                                      onClick={() => {
                                        setOpenMenuKey(null);
                                        onUnlinkEntry(entry);
                                      }}
                                      className="flex w-full items-center px-3 py-2 text-xs text-amber-300 hover:bg-amber-950/35 disabled:opacity-50"
                                    >
                                      Desvincular do elenco
                                    </button>
                                  )}
                                {entry.rosterItem && (
                                  <>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuKey(null);
                                        onOpenDrawer(entry, "story", true);
                                      }}
                                      className="flex w-full items-center px-3 py-2 text-xs text-[#f3e6d0] hover:bg-[#2a1d14]"
                                    >
                                      Editar registro
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={busy}
                                      onClick={() => {
                                        const item = entry.rosterItem;
                                        setOpenMenuKey(null);
                                        if (item) onArchiveRoster(item);
                                      }}
                                      className="flex w-full items-center px-3 py-2 text-xs text-red-300 hover:bg-red-950/40 disabled:opacity-50"
                                    >
                                      Arquivar do elenco
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile: cards compactos sem bloco de texto gigante */}
      <div className="space-y-2.5 md:hidden">
        {entries.map((entry) => {
          const info = describeRosterHero(entry);
          const nonlethal = Math.max(0, entry.vitals.nonlethalDamage ?? 0);
          const isUnclaimedRoster = Boolean(!entry.isConnected && entry.rosterItem);
          const isConnectedPlayerHero = Boolean(
            entry.isConnected && entry.heroId && entry.ownerUserId,
          );
          const isIncomplete = Boolean(entry.build && isIncompleteLegacyDraft(entry.build));
          const pendingInvite =
            (entry.rosterId ? pendingInviteByRosterId?.get(entry.rosterId) : undefined) ??
            (entry.ownerUserId ? pendingInviteByUserId?.get(entry.ownerUserId) : undefined);
          const entryExceptions = [
            ...(entry.heroId ? (alignmentExceptionsByHeroId?.get(entry.heroId) ?? []) : []),
            ...(!entry.heroId && entry.rosterId
              ? (alignmentExceptionsByRosterId?.get(entry.rosterId) ?? [])
              : []),
          ];

          return (
            <article
              key={entry.key}
              className={`space-y-3 rounded-2xl border p-3.5 text-xs ${
                highlightedRosterId && entry.rosterId === highlightedRosterId
                  ? "border-[#d4a054] bg-[#2a1d14]"
                  : "border-[#3a2a1c] bg-[#201610]"
              }`}
            >
              <div className="flex items-start gap-3">
                <CharacterAvatar
                  name={entry.name}
                  portrait={entry.build?.portrait}
                  characterId={entry.heroId ?? entry.rosterId ?? undefined}
                  tokenId={entry.build?.tokenId}
                  size="sm"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="text-sm font-semibold leading-snug text-[#f3e6d0]">
                      {entry.name}
                    </h4>
                    {entry.build?.alignment && (
                      <span className="rounded bg-[#2b1f16] px-1.5 py-0.5 text-[10px] text-[#d4a054]">
                        {entry.build.alignment}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-medium text-[#d6c3a9]">
                    {info.compactClassLabel}
                  </p>
                  <p className="text-[11px] text-[#8f7b65]">
                    {[
                      info.raceName || null,
                      `Nível ${info.totalLevel}`,
                      entry.playerLabel || "Sem jogador",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {entry.isConnected ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-800/60 bg-emerald-950/45 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                    ● Conectado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-700/60 bg-amber-950/45 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                    ◌ {entry.playerLabel ? `Elenco · ${entry.playerLabel}` : "Pré-cadastrado"}
                  </span>
                )}
                {isGm && entryExceptions.length > 0 && (
                  <span className="rounded-full border border-amber-500/70 bg-amber-950/55 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                    Exceção GM: tendência
                  </span>
                )}
                {isGm && isIncomplete && (
                  <span className="rounded-full border border-red-700/60 bg-red-950/45 px-2 py-0.5 text-[10px] font-medium text-red-200">
                    Incompleta
                  </span>
                )}
                {isGm && pendingInvite && (
                  <span className="rounded-full border border-sky-700/60 bg-sky-950/45 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                    Convite pendente
                  </span>
                )}
                <span className="rounded-full border border-[#3a2a1c] bg-[#16100c] px-2 py-0.5 text-[10px] tabular-nums text-[#e6d5bd]">
                  PV {entry.vitals.currentHp}/{info.maxHp ?? "?"}
                  {nonlethal > 0 ? ` · NL ${nonlethal}` : ""}
                </span>
                {info.ac !== null && (
                  <span className="rounded-full border border-[#3a2a1c] bg-[#16100c] px-2 py-0.5 text-[10px] tabular-nums text-[#b9a48a]">
                    CA {info.ac}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-[#2f2218] pt-2.5">
                <button
                  type="button"
                  onClick={() => onOpenDrawer(entry, "story")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-[11px] font-medium text-[#d6c3a9]"
                >
                  <StoryIcon />
                  História
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDrawer(entry, "sheet")}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                    entry.build
                      ? "border-emerald-800/60 bg-emerald-950/30 text-emerald-200"
                      : "border-[#3a2a1c] bg-[#16100c] text-[#9b866e]"
                  }`}
                >
                  <SheetIcon />
                  Ficha
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDrawer(entry, "inventory")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-[11px] font-medium text-[#d6c3a9]"
                >
                  <InventoryIcon />
                  Inventário
                </button>
                {isGm && heroBindingEnabled && isUnclaimedRoster && hasPlayerMembers && (
                  <>
                    {onBindEntry && (
                      <button
                        type="button"
                        disabled={busy || isIncomplete}
                        onClick={() => onBindEntry(entry)}
                        className="rounded-lg border border-[#d4a054]/60 bg-[#2a1d13] px-2.5 py-1.5 text-[11px] font-medium text-[#f0c36a] disabled:opacity-45"
                      >
                        Vincular ficha
                      </button>
                    )}
                    {onInviteBindEntry && (
                      <button
                        type="button"
                        disabled={busy || isIncomplete}
                        onClick={() => onInviteBindEntry(entry)}
                        className="rounded-lg border border-sky-800/60 bg-sky-950/35 px-2.5 py-1.5 text-[11px] font-medium text-sky-200 disabled:opacity-45"
                      >
                        Gerar convite
                      </button>
                    )}
                  </>
                )}
                {isGm && heroBindingEnabled && isConnectedPlayerHero && (
                  <>
                    {hasEligibleRoster && onBindEntry && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onBindEntry(entry)}
                        className="rounded-lg border border-[#d4a054]/60 bg-[#2a1d13] px-2.5 py-1.5 text-[11px] font-medium text-[#f0c36a] disabled:opacity-45"
                      >
                        Vincular ficha
                      </button>
                    )}
                    {onUnlinkEntry && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUnlinkEntry(entry)}
                        className="rounded-lg border border-amber-800/60 bg-amber-950/35 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 disabled:opacity-50"
                      >
                        Desvincular do elenco
                      </button>
                    )}
                  </>
                )}
                {isGm && entry.rosterItem && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenDrawer(entry, "story", true)}
                      className="ml-auto rounded-lg border border-[#3a2a1c] px-2.5 py-1.5 text-[11px] text-[#b9a48a]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (entry.rosterItem) onArchiveRoster(entry.rosterItem);
                      }}
                      className="rounded-lg border border-[#3a2a1c] px-2.5 py-1.5 text-[11px] text-red-300 disabled:opacity-50"
                    >
                      Arquivar
                    </button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
