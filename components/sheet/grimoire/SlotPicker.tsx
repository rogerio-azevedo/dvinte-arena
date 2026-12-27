"use client";

import { metamagicSlotAdjustment, validateDurationMetamagic, type DurationMetamagicFeat } from "@/lib/rules/spells/metamagic";
import { useCompendium } from "@/components/compendium/CompendiumContext";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  fetchCompendiumSearch,
  getCompendiumFavoritesSnapshot,
  getServerCompendiumRefsSnapshot,
  subscribeCompendiumPrefs,
  toggleCompendiumFavorite,
} from "@/lib/client/compendium";
import {
  SPELL_ROLE_PT,
  formatSpellListPt,
  type CompendiumSearchItem,
  type CompendiumSpellRole,
} from "@/lib/data/compendium/display";
import { SCHOOL_PT } from "@/lib/data/compendium/glossary";
import type { SupportLevel } from "@/lib/data/compendium/schema";
import type { GrimoireCircleView, GrimoireProgressionView } from "@/lib/game/grimoire-view";
import type { CharacterBuild } from "@/lib/rules/types";
import type { SlotPickerRequest } from "./PreparedCircleCard";
import { SpellCapabilityBadge } from "./SpellCapabilityBadge";
import { resolveSpellCapability } from "./spellCapability";

const PAGE_SIZE = 24;

interface SlotPickerProps {
  build: CharacterBuild;
  progression: GrimoireProgressionView;
  circleView: GrimoireCircleView;
  request: SlotPickerRequest;
  busy: boolean;
  onClose: () => void;
  onOpenCompendium: (spellId: string) => void;
  onPrepare: (
    spell: CompendiumSearchItem,
    quantity: number,
    metamagicFeatId?: DurationMetamagicFeat,
  ) => Promise<boolean>;
  onReplace: (spell: CompendiumSearchItem,metamagicFeatId?:DurationMetamagicFeat) => Promise<boolean>;
  onLearn: (spell: CompendiumSearchItem) => Promise<boolean>;
  onScribe: (spell: CompendiumSearchItem) => Promise<boolean>;
}

export function SlotPicker({
  build,
  progression,
  circleView,
  request,
  busy,
  onClose,
  onOpenCompendium,
  onPrepare,
  onReplace,
  onLearn,
  onScribe,
}: SlotPickerProps) {
  const isDomain = request.slotKind === "domain";
  const isReplace = request.mode === "replace";
  const isLearn = request.mode === "learn";
  const isScribe = request.mode === "scribe";

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [school, setSchool] = useState("");
  const [role, setRole] = useState<"" | CompendiumSpellRole>("");
  const [domainFilter, setDomainFilter] = useState<string>("all");
  const [supportFilter, setSupportFilter] = useState<"all" | "engine" | "manual">("all");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyAlreadyPrepared, setOnlyAlreadyPrepared] = useState(false);
  const [onlyCombatRoute, setOnlyCombatRoute] = useState(false);
  const [includeLowerCircles, setIncludeLowerCircles] = useState(false);
  const [page, setPage] = useState(1);
  const [qtyBySpell, setQtyBySpell] = useState<Record<string, number>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultState, setResultState] = useState<{
    key: string;
    items: CompendiumSearchItem[];
    total: number;
  }>({ key: "", items: [], total: 0 });

  const searchInputRef = useRef<HTMLInputElement>(null);
  const { isOpen: compendiumOpen } = useCompendium();

  const favorites = useSyncExternalStore(
    subscribeCompendiumPrefs,
    getCompendiumFavoritesSnapshot,
    getServerCompendiumRefsSnapshot,
  );
  const favoriteSpellIds = useMemo(
    () => new Set(favorites.filter((f) => f.kind === "spell").map((f) => f.id)),
    [favorites],
  );

  // Focus only on initial opening; inspecting an entry must not reset the picker.
  useEffect(() => { searchInputRef.current?.focus(); }, []);
  useEffect(() => {
    if (compendiumOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, compendiumOpen]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 160);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Target spell lists to query
  const effectiveLists = useMemo(() => {
    if (isDomain) {
      if (domainFilter !== "all" && progression.activeDomains.includes(domainFilter)) {
        return [domainFilter];
      }
      return progression.activeDomains;
    }
    // Contemplativo não-clérigo pode preparar magias de domínio nos espaços normais
    if (!progression.hasDomainSlots && progression.canAccessDomainSpells) {
      return [progression.listId, ...progression.activeDomains];
    }
    return [progression.listId];
  }, [isDomain, domainFilter, progression]);

  const canUpcast = !isLearn && !isScribe && request.targetCircle >= 1;
  const effectiveIncludeLower = canUpcast && includeLowerCircles;

  const supportLevels: SupportLevel[] | undefined = useMemo(
    () =>
      supportFilter === "engine"
        ? ["automated", "partial"]
        : supportFilter === "manual"
          ? ["manual", "reference"]
          : undefined,
    [supportFilter],
  );

  const needsClientSubset = onlyFavorites || onlyAlreadyPrepared || onlyCombatRoute;
  const fetchPage = needsClientSubset ? 1 : page;
  const fetchPageSize = needsClientSubset ? 100 : PAGE_SIZE;

  const queryKey = JSON.stringify({
    q: debouncedQuery.trim(),
    lists: effectiveLists,
    circle: request.targetCircle,
    lower: effectiveIncludeLower,
    school,
    role,
    support: supportFilter,
    page: fetchPage,
    pageSize: fetchPageSize,
    isScribe,
  });

  useEffect(() => {
    if (effectiveLists.length === 0) return;
    const controller = new AbortController();
    fetchCompendiumSearch(
      {
        q: debouncedQuery.trim() || undefined,
        kinds: ["spell"],
        spellLists: effectiveLists,
        ...(isScribe
          ? request.targetCircle >= 1
            ? { spellLevel: request.targetCircle }
            : { minSpellLevel: 1 }
          : effectiveIncludeLower
            ? {
                minSpellLevel: isDomain ? 1 : 0,
                maxSpellLevel: request.targetCircle,
              }
            : { spellLevel: request.targetCircle }),
        ...(school ? { spellSchools: [school] } : {}),
        ...(role ? { spellRoles: [role] } : {}),
        ...(supportLevels ? { support: supportLevels } : {}),
        sort: effectiveIncludeLower ? "spell-level-desc" : "name",
        page: fetchPage,
        pageSize: fetchPageSize,
      },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setResultState({ key: queryKey, items: res.items, total: res.total });
          setErrorMsg(null);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setErrorMsg(err instanceof Error ? err.message : "Erro ao consultar o compêndio.");
        }
      });

    return () => controller.abort();
  }, [
    debouncedQuery,
    effectiveLists,
    request.targetCircle,
    effectiveIncludeLower,
    isDomain,
    isScribe,
    school,
    role,
    supportLevels,
    fetchPage,
    fetchPageSize,
    queryKey,
  ]);

  const loading = effectiveLists.length > 0 && resultState.key !== queryKey;

  const preparedCountBySpell = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of circleView.normalGroups) {
      map.set(g.spellId, (map.get(g.spellId) ?? 0) + g.count);
    }
    if (circleView.domainOccurrence) {
      const id = circleView.domainOccurrence.spellId;
      map.set(id, (map.get(id) ?? 0) + 1);
    }
    return map;
  }, [circleView]);

  const knownSet = useMemo(
    () => new Set(build.grimoire?.knownSpells ?? []),
    [build.grimoire?.knownSpells],
  );
  const spellbookSet = useMemo(
    () => new Set([...(build.grimoire?.spellbook ?? []), ...build.spells]),
    [build.grimoire?.spellbook, build.spells],
  );
  const isGoodAlignment = build.alignment.endsWith("B");

  const evaluateItem = useMemo(() => {
    return (item: CompendiumSearchItem) => {
      const originDomains: string[] = [];
      let bestCircle: number | undefined;
      for (const listName of effectiveLists) {
        const lvl = item.spellLevels?.[listName];
        if (lvl === undefined) continue;
        if (listName.startsWith("domain:")) originDomains.push(listName);
        if (bestCircle === undefined || lvl < bestCircle) bestCircle = lvl;
      }
      const nativeCircle = bestCircle ?? request.targetCircle;

      let eligible = true;
      let needsScribe = false;
      let reasonPt: string | null = null;

      if (item.spellMeta?.sanctified && !isGoodAlignment) {
        eligible = false;
        reasonPt = "Magia Santificada exige tendência Bondosa (LB, NB ou CB).";
      } else if (isLearn) {
        if (knownSet.has(item.id)) {
          eligible = false;
          reasonPt = "Já está nas magias conhecidas.";
        } else if (circleView.knownFree <= 0) {
          eligible = false;
          reasonPt = "Limite de conhecidas atingido.";
        }
      } else if (isScribe) {
        if (spellbookSet.has(item.id)) {
          eligible = false;
          reasonPt = "Já inscrita no grimório.";
        }
      } else if (progression.usesSpellbook && nativeCircle > 0 && !spellbookSet.has(item.id)) {
        eligible = false;
        needsScribe = true;
        reasonPt = "Inscreva no grimório do Mago antes de preparar.";
      } else if (!isReplace) {
        if (isDomain && circleView.domainFree <= 0) {
          eligible = false;
          reasonPt = "Espaço de domínio ocupado.";
        } else if (!isDomain && circleView.normalFree <= 0) {
          eligible = false;
          reasonPt = "Sem espaços normais livres.";
        }
      }

      return { nativeCircle, originDomains, eligible, needsScribe, reasonPt };
    };
  }, [
    effectiveLists,
    request.targetCircle,
    isGoodAlignment,
    isLearn,
    isScribe,
    isReplace,
    isDomain,
    knownSet,
    spellbookSet,
    progression.usesSpellbook,
    circleView.knownFree,
    circleView.domainFree,
    circleView.normalFree,
  ]);

  // Filter + sort eligible options first!
  const displayedItems = useMemo(() => {
    let list = resultState.items;
    if (onlyFavorites) {
      list = list.filter((item) => favoriteSpellIds.has(item.id));
    }
    if (onlyAlreadyPrepared) {
      list = list.filter((item) => (preparedCountBySpell.get(item.id) ?? 0) > 0);
    }
    if (onlyCombatRoute) {
      list = list.filter(
        (item) =>
          resolveSpellCapability({
            spellId: item.id,
            snapshotSupport: item.support,
            surface: "slot-picker",
          }).runtimeExecutable,
      );
    }
    return [...list].sort((a, b) => {
      const ea = evaluateItem(a).eligible ? 0 : 1;
      const eb = evaluateItem(b).eligible ? 0 : 1;
      return ea - eb;
    });
  }, [resultState.items, onlyFavorites, onlyAlreadyPrepared, onlyCombatRoute, favoriteSpellIds, preparedCountBySpell, evaluateItem]);

  const totalPages = needsClientSubset ? 1 : Math.max(1, Math.ceil(resultState.total / PAGE_SIZE));
  const maxSelectableQty = isDomain || isReplace || isLearn || isScribe ? 1 : Math.max(1, circleView.normalFree);

  const headerTitle = isReplace
    ? `Substituir ${request.replaceTarget?.namePt ?? "magia"}`
    : isLearn
      ? `Aprender magia — ${request.targetCircle}º círculo`
      : isScribe
        ? `Inscrever no grimório — ${request.targetCircle}º círculo`
        : isDomain
          ? `Preparar domínio — ${request.targetCircle}º círculo`
          : `Preparar magia — ${request.targetCircle}º círculo`;

  const balanceLine = isLearn
    ? `Conhecidas: ${circleView.knownCount}/${circleView.knownCap} · ${circleView.knownFree} livre(s)`
    : isScribe
      ? `Grimório de ${progression.labelPt} (${progression.totalSpellbookCount} inscritas)`
      : isDomain
        ? `Espaço de domínio (${circleView.domainPrepared}/${circleView.capacity.domainCap}) · ${progression.activeDomains
            .map((d) => formatSpellListPt(d).replace(/^Domínio (?:do |da |das |dos )?/i, ""))
            .join(", ")}`
        : `Espaços normais: ${circleView.normalPrepared}/${circleView.capacity.normalCap} · ${circleView.normalFree} livre(s) · CD ${circleView.dc}`;

  return (
    <div
      role="dialog"
      aria-modal={compendiumOpen ? undefined : true}
      inert={compendiumOpen}
      aria-hidden={compendiumOpen || undefined}
      aria-label={headerTitle}
      data-testid="grimoire-slot-picker"
      className="fixed inset-0 z-[75] flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-[#4a3522] bg-[#16100c] text-[#f3e6d0] shadow-2xl sm:rounded-2xl">
        {/* Sticky Picker Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#3a2a1c] bg-[#1e150f] px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#f0c36a]">{headerTitle}</h3>
            <p className="mt-0.5 text-xs text-[#b9a48a]">{balanceLine}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] shrink-0 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 text-xs font-medium text-[#e6d7be] hover:border-[#d4a054] sm:min-h-[36px]"
          >
            Fechar
          </button>
        </div>

        {/* Search & Filters */}
        <div className="grid gap-2 border-b border-[#2a1f16] bg-[#18110c] px-4 py-2.5">
          <div className="flex flex-wrap gap-2">
            <input
              ref={searchInputRef}
              id="grimoire-slot-picker-search"
              name="grimoireSlotPickerSearch"
              type="search"
              aria-label="Buscar magia elegível (PT ou EN)"
              placeholder="Buscar por nome (PT ou EN), escola ou efeito..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              className="min-h-[40px] min-w-[12rem] flex-1 rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-3 text-xs text-[#f3e6d0] placeholder:text-[#7c6a57]"
            />

            <select
              id="grimoire-slot-picker-school"
              name="grimoireSlotPickerSchool"
              aria-label="Filtrar por escola"
              value={school}
              onChange={(e) => {
                setSchool(e.target.value);
                setPage(1);
              }}
              className="min-h-[40px] max-w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 text-xs text-[#f3e6d0]"
            >
              <option value="">Todas as escolas</option>
              {Object.entries(SCHOOL_PT).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>

            <select
              id="grimoire-slot-picker-role"
              name="grimoireSlotPickerRole"
              aria-label="Filtrar por função"
              value={role}
              onChange={(e) => {
                setRole(e.target.value as "" | CompendiumSpellRole);
                setPage(1);
              }}
              className="min-h-[40px] max-w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 text-xs text-[#f3e6d0]"
            >
              <option value="">Todas as funções</option>
              {(Object.entries(SPELL_ROLE_PT) as [CompendiumSpellRole, string][]).map(
                ([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ),
              )}
            </select>

            {isDomain && progression.activeDomains.length > 1 && (
              <select
                id="grimoire-slot-picker-domain"
                name="grimoireSlotPickerDomain"
                aria-label="Filtrar domínio específico"
                value={domainFilter}
                onChange={(e) => {
                  setDomainFilter(e.target.value);
                  setPage(1);
                }}
                className="min-h-[40px] max-w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 text-xs text-[#f3e6d0]"
              >
                <option value="all">Todos os meus domínios ({progression.activeDomains.length})</option>
                {progression.activeDomains.map((dom) => (
                  <option key={dom} value={dom}>
                    {formatSpellListPt(dom)}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Filter pills row */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              aria-pressed={onlyFavorites}
              onClick={() => {
                setOnlyFavorites((v) => !v);
                setPage(1);
              }}
              className={`min-h-[32px] rounded-full border px-2.5 transition ${
                onlyFavorites
                  ? "border-[#f0c36a] bg-[#2e2011] text-[#f0c36a]"
                  : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]"
              }`}
            >
              ★ Favoritas
            </button>

            {!isLearn && !isScribe && (
              <button
                type="button"
                aria-pressed={onlyAlreadyPrepared}
                onClick={() => {
                  setOnlyAlreadyPrepared((v) => !v);
                  setPage(1);
                }}
                className={`min-h-[32px] rounded-full border px-2.5 transition ${
                  onlyAlreadyPrepared
                    ? "border-[#f0c36a] bg-[#2e2011] text-[#f0c36a]"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]"
                }`}
              >
                Já preparadas
              </button>
            )}

            <button
              type="button"
              aria-pressed={onlyCombatRoute}
              onClick={() => {
                setOnlyCombatRoute((v) => !v);
                setPage(1);
              }}
              className={`min-h-[32px] rounded-full border px-2.5 transition ${
                onlyCombatRoute
                  ? "border-sky-500/70 bg-sky-950/50 text-sky-200"
                  : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]"
              }`}
            >
              Com rota de combate
            </button>

            {canUpcast && (
              <button
                type="button"
                aria-pressed={includeLowerCircles}
                onClick={() => {
                  setIncludeLowerCircles((v) => !v);
                  setPage(1);
                }}
                className={`min-h-[32px] rounded-full border px-2.5 transition ${
                  includeLowerCircles
                    ? "border-sky-500/70 bg-sky-950/50 text-sky-200"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]"
                }`}
              >
                Incluir círculos inferiores (0º–{request.targetCircle}º)
              </button>
            )}

            <select
              id="grimoire-slot-picker-support"
              name="grimoireSlotPickerSupport"
              aria-label="Filtrar por suporte do motor"
              value={supportFilter}
              onChange={(e) => {
                setSupportFilter(e.target.value as "all" | "engine" | "manual");
                setPage(1);
              }}
              className="min-h-[32px] max-w-full rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2.5 text-[11px] text-[#b9a48a]"
            >
              <option value="all">Suporte: todos</option>
              <option value="engine">Automático / Parcial</option>
              <option value="manual">Manual / Consulta</option>
            </select>
          </div>
        </div>

        {/* Results body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {errorMsg && (
            <div
              role="alert"
              className="mb-3 rounded-lg border border-red-800/70 bg-red-950/40 px-3 py-2 text-xs text-red-200"
            >
              {errorMsg}
            </div>
          )}

          <p className="mb-2 text-[11px] text-[#9b866e]">
            {loading
              ? "Buscando magias elegíveis..."
              : `${needsClientSubset ? displayedItems.length : resultState.total} magia${
                  (needsClientSubset ? displayedItems.length : resultState.total) === 1 ? "" : "s"
                } encontrada${
                  (needsClientSubset ? displayedItems.length : resultState.total) === 1 ? "" : "s"
                }`}
          </p>

          {!loading && displayedItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#3a2a1c] bg-[#140f0c] p-5 text-center text-xs text-[#9b866e]">
              Nenhuma magia encontrada com esses filtros. Tente limpar a busca ou incluir círculos
              inferiores.
            </div>
          ) : (
            <ul className="grid gap-2">
              {displayedItems.map((item) => {
                const { nativeCircle, originDomains, eligible, needsScribe, reasonPt } =
                  evaluateItem(item);
                const isUpcast = !isLearn && !isScribe && nativeCircle < request.targetCircle;
                const prepCount = preparedCountBySpell.get(item.id) ?? 0;
                const isFav = favoriteSpellIds.has(item.id);
                const qty = Math.min(maxSelectableQty, Math.max(1, qtyBySpell[item.id] ?? 1));
                const nextNormalUsed = circleView.normalPrepared + qty;
                const nextNormalFree = Math.max(0, circleView.capacity.normalCap - nextNormalUsed);

                return (
                  <li
                    key={item.id}
                    className={`grid gap-2 rounded-xl border p-3 text-xs ${
                      eligible
                        ? "border-[#3a2a1c] bg-[#140f0c]"
                        : "border-[#2a1f16] bg-[#120d0a] opacity-75"
                    }`}
                  >
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[#f3e6d0]">{item.namePt}</span>
                          {item.nameEn && item.nameEn !== item.namePt && (
                            <span className="text-[10px] text-[#7c6a57]">({item.nameEn})</span>
                          )}
                          {isUpcast ? (
                            <span className="rounded border border-sky-700/60 bg-sky-950/50 px-1.5 py-0 text-[10px] font-medium text-sky-200">
                              {nativeCircle}º → espaço {request.targetCircle}º
                            </span>
                          ) : (
                            <span className="rounded bg-[#2a1d12] px-1.5 py-0 text-[10px] text-[#d4a054]">
                              {nativeCircle}º
                            </span>
                          )}
                          <SpellCapabilityBadge
                            spellId={item.id}
                            snapshotSupport={item.support}
                            surface="slot-picker"
                            compact
                            showReason
                          />
                          {item.spellMeta?.role && (
                            <span className="rounded-full border border-[#3a2a1c] bg-[#1d140e] px-1.5 py-0 text-[9px] text-[#c7b398]">
                              {SPELL_ROLE_PT[item.spellMeta.role]}
                            </span>
                          )}
                          {prepCount > 0 && (
                            <span className="rounded-full border border-emerald-700/60 bg-emerald-950/40 px-1.5 py-0 text-[9px] text-emerald-200">
                              Já preparada ×{prepCount}
                            </span>
                          )}
                          {originDomains.map((dom) => (
                            <span
                              key={dom}
                              className="rounded-full border border-[#5a4129] bg-[#24180e] px-1.5 py-0 text-[9px] text-[#f0c36a]"
                            >
                              [D] {formatSpellListPt(dom).replace(/^Domínio (?:do |da |das |dos )?/i, "")}
                            </span>
                          ))}
                        </div>

                        {/* Metadata line: school · casting time · range · duration */}
                        {item.spellMeta && (
                          <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-[#a58f74]">
                            <span>{SCHOOL_PT[item.spellMeta.school] ?? item.spellMeta.school}</span>
                            <span>·</span>
                            <span>{item.spellMeta.castingTimePt}</span>
                            <span>·</span>
                            <span>{item.spellMeta.rangeTextPt}</span>
                            <span>·</span>
                            <span>{item.spellMeta.durationTextPt}</span>
                          </div>
                        )}

                        <p className="mt-1 text-[11px] text-[#9b866e]">{item.summaryPt}</p>
                        {reasonPt && !eligible && (
                          <p className="mt-1 text-[10px] text-amber-300">{reasonPt}</p>
                        )}
                      </div>

                      {/* Item actions */}
                      <div className="flex flex-wrap items-center justify-end gap-1.5 sm:shrink-0">
                        <button
                          type="button"
                          aria-label={isFav ? `Remover ${item.namePt} das favoritas` : `Favoritar ${item.namePt}`}
                          aria-pressed={isFav}
                          onClick={() =>
                            toggleCompendiumFavorite({
                              id: item.id,
                              kind: "spell",
                              namePt: item.namePt,
                            })
                          }
                          className={`min-h-[36px] min-w-[36px] rounded-lg border text-xs ${
                            isFav
                              ? "border-[#f0c36a] bg-[#2e2011] text-[#f0c36a]"
                              : "border-[#3a2a1c] text-[#8f7b65] hover:border-[#d4a054]"
                          }`}
                        >
                          {isFav ? "★" : "☆"}
                        </button>
                        <button
                          type="button"
                          aria-label={`Consultar magia ${item.namePt} no compêndio`}
                          onClick={() => onOpenCompendium(item.id)}
                          className="min-h-[36px] min-w-[36px] rounded-lg border border-[#3a2a1c] text-xs text-[#d4a054] hover:border-[#d4a054]"
                        >
                          ⓘ
                        </button>

                        {/* Batch quantity selector when preparing normal slots with >=2 free */}
                        {eligible && !isDomain && !isReplace && !isLearn && !isScribe && maxSelectableQty >= 2 && (
                          <div className="flex items-center rounded-lg border border-[#3a2a1c] bg-[#1c130d]">
                            <button
                              type="button"
                              aria-label={`Diminuir quantidade de ${item.namePt}`}
                              disabled={busy || qty <= 1}
                              onClick={() =>
                                setQtyBySpell((prev) => ({ ...prev, [item.id]: Math.max(1, qty - 1) }))
                              }
                              className="min-h-[36px] min-w-[30px] text-xs font-bold text-[#d4a054] disabled:opacity-35"
                            >
                              −
                            </button>
                            <span className="px-1.5 text-[11px] font-semibold text-[#f3e6d0]">
                              ×{qty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Aumentar quantidade de ${item.namePt}`}
                              disabled={busy || qty >= maxSelectableQty}
                              onClick={() =>
                                setQtyBySpell((prev) => ({
                                  ...prev,
                                  [item.id]: Math.min(maxSelectableQty, qty + 1),
                                }))
                              }
                              className="min-h-[36px] min-w-[30px] text-xs font-bold text-[#d4a054] disabled:opacity-35"
                            >
                              +
                            </button>
                          </div>
                        )}

                        {needsScribe ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              await onScribe(item);
                            }}
                            className="min-h-[40px] rounded-lg border border-[#d4a054] bg-[#2a1d12] px-3 text-xs font-semibold text-[#f0c36a] hover:border-[#f0c36a] disabled:opacity-40 sm:min-h-[36px]"
                          >
                            Inscrever
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy || !eligible}
                            title={
                              eligible && !isDomain && !isReplace && !isLearn && !isScribe
                                ? `Saldo após preparo: ${nextNormalUsed}/${circleView.capacity.normalCap} (${nextNormalFree} ${
                                    nextNormalFree === 1 ? "livre" : "livres"
                                  })`
                                : reasonPt ?? undefined
                            }
                            onClick={async () => {
                              let ok = false;
                              if (isReplace) {
                                ok = await onReplace(item);
                              } else if (isLearn) {
                                ok = await onLearn(item);
                              } else if (isScribe) {
                                ok = await onScribe(item);
                              } else {
                                ok = await onPrepare(item, qty);
                              }
                              if (ok && (isDomain || isReplace || (isLearn && circleView.knownFree <= 1) || (!isLearn && !isScribe && nextNormalFree <= 0))) {
                                onClose();
                              }
                            }}
                            className="min-h-[40px] rounded-lg bg-[#c45c26] px-3 text-xs font-semibold text-white hover:bg-[#d66a31] disabled:cursor-not-allowed disabled:opacity-35 sm:min-h-[36px]"
                          >
                            {isReplace
                              ? "Substituir"
                              : isLearn
                                ? "Aprender"
                                : isScribe
                                  ? "Inscrever"
                                  : qty > 1
                                    ? `Preparar ×${qty}`
                                    : "Preparar"}
                          </button>
                        )}
                      </div>
                    </div>

                    {eligible && !needsScribe && !isLearn && !isScribe && isUpcast && (
                      <div className="flex flex-wrap gap-2">
                        {(["extend-spell", "persistent-spell"] as const).filter(feat =>
                          (isDomain ? effectiveLists.some(list=>item.spellLevels?.[list]!==undefined && item.spellLevels[list]!+metamagicSlotAdjustment(feat)===request.targetCircle) : nativeCircle + metamagicSlotAdjustment(feat) === request.targetCircle) &&
                          !validateDurationMetamagic(build.feats, item.id, feat)
                        ).map(feat => <button key={feat} type="button" disabled={busy}
                          className="rounded-lg border border-amber-600/60 px-3 py-2 text-amber-100 disabled:opacity-40"
                          onClick={async () => {
                            const ok = isReplace?await onReplace(item,feat):await onPrepare(item,isDomain?1:qty,feat);
                            if (ok && (isDomain || isReplace || nextNormalFree <= 0)) onClose();
                          }}>
                          {isReplace?"Substituir por":"Preparar"} {feat === "persistent-spell" ? "Persistente (24h, +6)" : "Estendida (×2, +1)"}
                        </button>)}
                      </div>
                    )}
                    {/* Live balance preview for multi-copy preparations */}
                    {eligible && !isDomain && !isReplace && !isLearn && !isScribe && qty > 1 && (
                      <p className="text-[10px] text-[#d4a054]">
                        Prévia: após preparar ×{qty}, o {request.targetCircle}º círculo ficará com{" "}
                        {nextNormalUsed}/{circleView.capacity.normalCap} normais ({nextNormalFree}{" "}
                        {nextNormalFree === 1 ? "vaga livre" : "vagas livres"}).
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Sticky Footer with Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3a2a1c] bg-[#1e150f] px-4 py-2.5 text-xs">
          <span className="text-[11px] text-[#9b866e]">
            {totalPages > 1
              ? `Página ${page} de ${totalPages} (${resultState.total} magias)`
              : "Clique em ⓘ para ver regras completas, alcance e CD calculada."}
          </span>
          <div className="flex items-center gap-2">
            {totalPages > 1 && (
              <>
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[36px] rounded-lg border border-[#3a2a1c] px-2.5 text-xs text-[#e6d7be] hover:border-[#d4a054] disabled:opacity-35"
                >
                  ← Anterior
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[36px] rounded-lg border border-[#3a2a1c] px-2.5 text-xs text-[#e6d7be] hover:border-[#d4a054] disabled:opacity-35"
                >
                  Próxima →
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
