"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchCompendiumEntry, fetchCompendiumSearch } from "@/lib/client/compendium";
import { SUPPORT_BADGE_STYLE } from "@/lib/data/compendium/display";
import { SUPPORT_LEVEL_PT } from "@/lib/data/compendium/glossary";
import type { CompendiumIndexEntry, SpellEntry } from "@/lib/data/compendium/schema";
import { resolveLoadout } from "@/lib/data/srd";
import {
  ANYSPELL_RULE_SPECS,
  ARCANE_LIST_LABEL_PT,
  ARCANE_SPELL_LISTS,
  anyspellDomainEntryId,
  formatAnyspellSlotStatusPt,
  inspectCharacterArcaneWrittenSources,
  isAnyspellArcaneSpellExecutable,
  listArcaneLevelsForSpell,
  type VerifiedArcaneWrittenSource,
} from "@/lib/rules/anyspell";
import { SPELLS } from "@/lib/rules/spells/catalog";
import { getHonestCatalogSupportForSpell } from "@/lib/rules/spells/runtime-contract";
import type {
  AnyspellPreparationMeta,
  AnyspellSourceKind,
  AnyspellSpellId,
  ArcaneSpellListId,
  CharacterBuild,
} from "@/lib/rules/types";

export interface AnyspellPreparePayload {
  domainSlotCircle: 3 | 6;
  spellId: string;
  entryId: string;
  progressionId: string;
  arcaneListId?: ArcaneSpellListId;
  sourceKind: AnyspellSourceKind;
  sourceInstanceId?: string;
  gmAuditNote?: string;
}

export type AnyspellUiSurface = "sheet" | "campaign-session" | "arena-sandbox";

interface ResolvedWrittenCandidate {
  key: string;
  source: VerifiedArcaneWrittenSource;
  namePt: string;
  summaryPt: string;
  support: SpellEntry["support"];
  arcaneLevels: Array<{ listId: ArcaneSpellListId; circle: number }>;
  hasSomatic: boolean;
  executable: boolean;
  eligible: boolean;
  ineligibleReason?: string;
}

function fallbackLevelsFromEngine(spellId: string): Record<string, number> {
  const def = SPELLS.find((s) => s.id === spellId);
  if (!def) return {};
  const map: Record<string, number> = { ...(def.levelsByList ?? {}) };
  for (const cls of def.classes) {
    if (map[cls] === undefined) map[cls] = def.level;
  }
  return map;
}

export function AnyspellDomainSlotCard({
  build,
  anyspellSpellId,
  progressionId = "cleric",
  wisdomMod,
  casterLevel,
  effectiveArcaneSpellFailurePercent,
  preparation,
  spent = false,
  editable = false,
  inCombat = false,
  allowGmGrantedSource = false,
  allowClearPrecombat = false,
  surface = "sheet",
  explorationClockMinutes,
  busy = false,
  onOpenCompendium,
  onUnprepare,
  onPrepare,
  onClear,
  onCastManual,
}: {
  build: CharacterBuild;
  anyspellSpellId: AnyspellSpellId;
  progressionId?: string;
  wisdomMod: number;
  casterLevel: number;
  effectiveArcaneSpellFailurePercent?: number;
  preparation?: AnyspellPreparationMeta;
  spent?: boolean;
  editable?: boolean;
  inCombat?: boolean;
  allowGmGrantedSource?: boolean;
  allowClearPrecombat?: boolean;
  surface?: AnyspellUiSurface;
  explorationClockMinutes?: number;
  busy?: boolean;
  onOpenCompendium?: (spellId: string) => void;
  onUnprepare?: () => void;
  onPrepare?: (payload: AnyspellPreparePayload) => Promise<boolean>;
  onClear?: (entryId: string, domainSlotCircle: 3 | 6) => Promise<boolean>;
  onCastManual?: (entryId: string, prep: AnyspellPreparationMeta) => Promise<boolean>;
}) {
  const spec = ANYSPELL_RULE_SPECS[anyspellSpellId];
  const entryId = anyspellDomainEntryId(progressionId, anyspellSpellId);
  const [expanded, setExpanded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [selectedArcaneListByKey, setSelectedArcaneListByKey] = useState<Record<string, ArcaneSpellListId>>({});

  // Modo GM-granted (pesquisa no compêndio com nota de auditoria obrigatória)
  const [gmMode, setGmMode] = useState(false);
  const [gmArcaneList, setGmArcaneList] = useState<ArcaneSpellListId>("wizard");
  const [gmCircleFilter, setGmCircleFilter] = useState<string>("all");
  const [gmQuery, setGmQuery] = useState("");
  const [gmDebouncedQuery, setGmDebouncedQuery] = useState("");
  const [gmAuditNote, setGmAuditNote] = useState("");
  const [gmCatalog, setGmCatalog] = useState<{
    key: string;
    items: CompendiumIndexEntry[];
    total: number;
  }>({ key: "", items: [], total: 0 });

  // Metadados enriquecidos do compêndio para fontes escritas próprias
  const [fetchedSpellEntries, setFetchedSpellEntries] = useState<Record<string, SpellEntry>>({});

  const inspected = useMemo(() => inspectCharacterArcaneWrittenSources(build), [build]);
  const asfPercent = useMemo(() => effectiveArcaneSpellFailurePercent ?? resolveLoadout(build).arcaneSpellFailure, [build, effectiveArcaneSpellFailurePercent]);
  const wisdomScore = 10 + wisdomMod * 2;

  const missingOwnSpellIds = useMemo(() => {
    if (!expanded) return [];
    const unique = new Set<string>();
    for (const src of inspected.sources) {
      if (!fetchedSpellEntries[src.spellId]) unique.add(src.spellId);
    }
    return [...unique];
  }, [expanded, inspected.sources, fetchedSpellEntries]);

  useEffect(() => {
    if (!expanded || missingOwnSpellIds.length === 0) return;
    const controller = new AbortController();
    for (const spellId of missingOwnSpellIds) {
      fetchCompendiumEntry(spellId, "spell", controller.signal)
        .then((res) => {
          if (!controller.signal.aborted && res.entry.kind === "spell") {
            setFetchedSpellEntries((prev) => ({
              ...prev,
              [spellId]: res.entry as SpellEntry,
            }));
          }
        })
        .catch(() => {
          // fallback silencioso usa snapshots/SPELLS
        });
    }
    return () => controller.abort();
  }, [expanded, missingOwnSpellIds]);

  useEffect(() => {
    if (!expanded || !gmMode) return;
    const timer = window.setTimeout(() => setGmDebouncedQuery(gmQuery), 160);
    return () => window.clearTimeout(timer);
  }, [expanded, gmMode, gmQuery]);

  const gmSearchKey = `${gmArcaneList}::${gmCircleFilter}::${gmDebouncedQuery.trim()}`;

  useEffect(() => {
    if (!expanded || !gmMode || !allowGmGrantedSource || gmCatalog.key === gmSearchKey) return;
    const controller = new AbortController();
    fetchCompendiumSearch(
      {
        q: gmDebouncedQuery.trim() || undefined,
        kinds: ["spell"],
        spellList: gmArcaneList,
        spellLevel: gmCircleFilter !== "all" ? Number(gmCircleFilter) : undefined,
        sort: "name",
        page: 1,
        pageSize: 80,
      },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          const allowed = res.items.filter((item) => {
            const c = item.spellLevels?.[gmArcaneList];
            return typeof c === "number" && c <= spec.maxArcaneCircle;
          });
          setGmCatalog({ key: gmSearchKey, items: allowed, total: allowed.length });
        }
      })
      .catch(() => {
        // fallback silencioso
      });
    return () => controller.abort();
  }, [
    expanded,
    gmMode,
    allowGmGrantedSource,
    gmArcaneList,
    gmCircleFilter,
    gmDebouncedQuery,
    gmSearchKey,
    gmCatalog.key,
    spec.maxArcaneCircle,
  ]);

  const writtenCandidates = useMemo<ResolvedWrittenCandidate[]>(() => {
    return inspected.sources.map((src, idx) => {
      const comp = fetchedSpellEntries[src.spellId];
      const snap = build.grimoire?.spellSnapshots?.[src.spellId];
      const engineDef = SPELLS.find((s) => s.id === src.spellId);
      const levelsMap = comp?.levelsByList ?? fallbackLevelsFromEngine(src.spellId);
      const allArcaneLevels = listArcaneLevelsForSpell(levelsMap).filter((lv) =>
        src.sourceKind === "spellbook" ? lv.listId === "wizard" : true,
      );
      const eligibleLevels = allArcaneLevels.filter((lv) => lv.circle <= spec.maxArcaneCircle);
      const support: SpellEntry["support"] =
        comp?.support ??
        snap?.support ??
        (engineDef ? (engineDef.support ?? getHonestCatalogSupportForSpell(engineDef.id)) : "reference");
      const namePt = comp?.namePt ?? snap?.namePt ?? engineDef?.name ?? src.spellId;
      const summaryPt = comp?.summaryPt ?? snap?.summaryPt ?? engineDef?.description ?? "";
      const hasSomatic = comp
        ? Boolean(comp.components.somatic)
        : engineDef
          ? engineDef.components?.somatic !== false
          : true;
      const executable = isAnyspellArcaneSpellExecutable(src.spellId, support);

      let ineligibleReason: string | undefined;
      if (allArcaneLevels.length === 0) {
        ineligibleReason = "Não é magia arcana.";
      } else if (eligibleLevels.length === 0) {
        const minCircle = Math.min(...allArcaneLevels.map((l) => l.circle));
        ineligibleReason = `${minCircle}º círculo arcano excede limite de ${spec.namePt} (até ${spec.maxArcaneCircle}º).`;
      } else {
        const minEligible = Math.min(...eligibleLevels.map((l) => l.circle));
        if (wisdomScore < Math.max(10 + spec.domainSlotCircle, 10 + minEligible)) {
          ineligibleReason = `Sabedoria insuficiente (requer SAB ${Math.max(10 + spec.domainSlotCircle, 10 + minEligible)}).`;
        }
      }

      return {
        key: `${src.sourceKind}:${src.sourceInstanceId ?? src.sourceItemId ?? src.spellId}:${idx}`,
        source: src,
        namePt,
        summaryPt,
        support,
        arcaneLevels: eligibleLevels.length > 0 ? eligibleLevels : allArcaneLevels,
        hasSomatic,
        executable,
        eligible: !ineligibleReason,
        ineligibleReason,
      };
    });
  }, [inspected.sources, fetchedSpellEntries, build.grimoire?.spellSnapshots, spec, wisdomScore]);

  const timeNotice =
    surface === "campaign-session"
      ? `Avança o relógio de exploração da sessão em +15 min${
          explorationClockMinutes !== undefined
            ? ` (${explorationClockMinutes} → ${explorationClockMinutes + 15} min)`
            : ""
        }. Não consome a fonte escrita.`
      : surface === "arena-sandbox"
        ? "Setup pré-combate isolado (15 min registrados). Não altera a ficha global nem consome itens."
        : "Preparo pré-combate de 15 min fora de combate. Não consome pergaminho/grimório e não aprende a magia permanentemente.";

  const effectiveBusy = busy || submitting;

  async function handleConfirmPrepare(payload: AnyspellPreparePayload) {
    if (!onPrepare || effectiveBusy) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      const ok = await onPrepare(payload);
      if (ok) {
        setExpanded(false);
        setGmAuditNote("");
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Erro ao preparar magia arcana.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClear() {
    if (!onClear || effectiveBusy) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      await onClear(entryId, spec.domainSlotCircle);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Erro ao limpar preparo.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCastManual() {
    if (!onCastManual || !preparation || effectiveBusy) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      await onCastManual(entryId, preparation);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Erro ao declarar conjuração manual.");
    } finally {
      setSubmitting(false);
    }
  }

  // Estado 2: já preparado com magia arcana no slot de domínio
  if (preparation) {
    const dc = 10 + preparation.arcaneCircle + wisdomMod;
    const statusLine = formatAnyspellSlotStatusPt(preparation, spent);
    return (
      <li
        data-testid={`anyspell-slot-${spec.domainSlotCircle}`}
        className="grid gap-2 rounded-xl border border-violet-500/45 bg-[#1b1420] px-3 py-2.5 text-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[#f3e6d0]">{statusLine}</span>
              <span
                className={`rounded-full border px-1.5 py-0 text-[10px] font-medium ${
                  spent
                    ? "border-stone-600 bg-stone-900/70 text-stone-300"
                    : preparation.requiresManualAdjudication
                      ? "border-amber-500/60 bg-amber-950/60 text-amber-200"
                      : "border-emerald-500/60 bg-emerald-950/60 text-emerald-200"
                }`}
              >
                {spent
                  ? "Gasto hoje"
                  : preparation.requiresManualAdjudication
                    ? "Manual (arbitragem GM)"
                    : "Pronta na ActionBar"}
              </span>
            </div>
            <p className="text-[11px] text-[#c8b6d4]">
              Arcana ({ARCANE_LIST_LABEL_PT[preparation.arcaneListId]} {preparation.arcaneCircle}º) · NC{" "}
              {casterLevel} · CD {dc} (Sabedoria) ·{" "}
              {preparation.hasSomaticComponent
                ? asfPercent > 0
                  ? `Falha arcana ${asfPercent}%`
                  : "Gestual (0% ASF)"
                : "Sem componente gestual (sem ASF)"}{" "}
              · Sem DMM (arcana)
            </p>
            <p className="text-[10px] text-[#a594b5]">
              Fonte: {preparation.sourceLabel} (não consumida) · Preparo de 15 min concluído
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {onOpenCompendium && (
              <button
                type="button"
                aria-label={`Consultar magia ${preparation.arcaneSpellNamePt} no compêndio`}
                onClick={() => onOpenCompendium(preparation.arcaneSpellId)}
                className="min-h-8 rounded-full border border-[#3a2a1c] px-2 text-[10px] text-[#d4a054] hover:border-[#d4a054]"
              >
                ⓘ
              </button>
            )}
            {preparation.requiresManualAdjudication && !spent && onCastManual && (
              <button
                type="button"
                disabled={effectiveBusy}
                onClick={() => void handleCastManual()}
                className="min-h-9 rounded-full border border-amber-500/70 bg-amber-900/60 px-3 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-800/70 disabled:opacity-40"
              >
                Conjurar (arbitragem GM)
              </button>
            )}
            {allowClearPrecombat && !spent && !inCombat && onClear && (
              <button
                type="button"
                disabled={effectiveBusy}
                onClick={() => void handleClear()}
                className="min-h-9 rounded-full border border-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f3e6d0] disabled:opacity-40"
              >
                Resetar preparo
              </button>
            )}
            {editable && !inCombat && onUnprepare && !spent && (
              <button
                type="button"
                disabled={effectiveBusy}
                onClick={onUnprepare}
                className="min-h-8 text-[11px] text-[#c45c26] hover:underline disabled:opacity-40"
              >
                Remover
              </button>
            )}
          </div>
        </div>
        {localError && (
          <p role="alert" className="text-[11px] text-red-300">
            {localError}
          </p>
        )}
      </li>
    );
  }

  // Estado 1: Anyspell / Anyspell Maior preparada no slot de domínio, aguardando preparo arcano de 15 min
  return (
    <li
      data-testid={`anyspell-slot-${spec.domainSlotCircle}`}
      className="grid gap-2 rounded-xl border border-[#5a4129] bg-[#1a130e] px-3 py-2.5 text-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-[#f0c36a]">
              {spec.namePt} — Preparar magia arcana (15 min)
            </span>
            <span className="rounded-full border border-[#d4a054]/45 bg-[#2a1d12] px-2 py-0 text-[10px] text-[#f0c36a]">
              Domínio · {spec.domainSlotCircle}º (até {spec.maxArcaneCircle}º arcano)
            </span>
            {spent && (
              <span className="rounded-full border border-stone-600 bg-stone-900/70 px-1.5 py-0 text-[10px] text-stone-300">
                Gasto hoje
              </span>
            )}
          </div>
          <p
            title="Anyspell possui tempo de conjuração de 15 minutos e funciona como preparo fora de combate; a magia arcana escolhida ocupa este espaço de domínio e só então aparece para conjuração."
            className="text-[11px] text-[#b9a48a]"
          >
            Fora da barra de combate até preparar: conjuração de 15 min fora de combate. A magia arcana escolhida ocupa este espaço de domínio (NC {casterLevel} · CD Sabedoria{asfPercent > 0 ? ` · ASF ${asfPercent}% se gestual` : ""}).
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {onOpenCompendium && (
            <button
              type="button"
              aria-label={`Consultar magia ${spec.namePt} no compêndio`}
              onClick={() => onOpenCompendium(spec.id)}
              className="min-h-8 rounded-full border border-[#3a2a1c] px-2 text-[10px] text-[#d4a054] hover:border-[#d4a054]"
            >
              ⓘ
            </button>
          )}
          {onPrepare && !spent && (
            <button
              type="button"
              disabled={effectiveBusy || inCombat}
              title={
                inCombat
                  ? "Indisponível em combate: Anyspell exige 15 minutos fora de combate."
                  : `Escolher magia arcana de 0º a ${spec.maxArcaneCircle}º círculo (15 min)`
              }
              onClick={() => {
                setLocalError(null);
                setExpanded((v) => !v);
              }}
              className="min-h-9 rounded-full bg-[#c45c26] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#d66931] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {inCombat
                ? "Indisponível em combate (15 min)"
                : expanded
                  ? "Fechar preparo"
                  : "Preparar magia arcana (15 min)"}
            </button>
          )}
          {editable && !inCombat && onUnprepare && !spent && (
            <button
              type="button"
              disabled={effectiveBusy}
              onClick={onUnprepare}
              className="min-h-8 text-[11px] text-[#c45c26] hover:underline disabled:opacity-40"
            >
              Remover
            </button>
          )}
        </div>
      </div>

      {expanded && !inCombat && !spent && (
        <div className="grid gap-2.5 border-t border-[#3a2a1c] pt-2.5">
          <p className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[11px] text-[#d4b88c]">
            {timeNotice}
          </p>

          {allowGmGrantedSource && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setGmMode(false)}
                className={`min-h-9 rounded-full border px-3 py-1 text-[11px] ${
                  !gmMode
                    ? "border-[#d4a054] bg-[#2a1d12] text-[#f0c36a]"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                }`}
              >
                Fontes escritas do personagem ({writtenCandidates.length})
              </button>
              <button
                type="button"
                onClick={() => setGmMode(true)}
                className={`min-h-9 rounded-full border px-3 py-1 text-[11px] ${
                  gmMode
                    ? "border-amber-400 bg-amber-950/60 text-amber-100"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                }`}
              >
                Fonte externa concedida pelo Mestre (GM)
              </button>
            </div>
          )}

          {localError && (
            <p role="alert" className="rounded-lg border border-red-800/70 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-200">
              {localError}
            </p>
          )}

          {!gmMode ? (
            <div className="grid gap-2">
              {writtenCandidates.length === 0 ? (
                <div className="rounded-lg border border-amber-700/45 bg-amber-950/25 p-2.5 text-[11px] text-amber-100">
                  <p className="font-medium text-amber-200">
                    Nenhuma fonte escrita arcana verificada encontrada na ficha.
                  </p>
                  <p className="mt-1 text-[#d4c2a8]">
                    Anyspell exige um <strong>pergaminho arcano identificado</strong> no inventário ou uma magia inscrita em <strong>grimório</strong> (não basta existir no compêndio).
                    {allowGmGrantedSource
                      ? " Como Mestre, você pode usar a aba “Fonte externa concedida pelo Mestre (GM)” acima para registrar acesso auditado."
                      : " Adquira um pergaminho arcano na Loja ou peça acesso a um grimório/pergaminho ao Mestre na campanha."}
                  </p>
                  {inspected.unidentifiedArcaneScrollSpellIds.size > 0 && (
                    <p className="mt-1 text-amber-300">
                      Há pergaminho(s) arcano(s) não identificado(s) no inventário — identifique antes de preparar.
                    </p>
                  )}
                  {inspected.divineScrollSpellIds.size > 0 && (
                    <p className="mt-1 text-[#b9a48a]">
                      Pergaminhos divinos no inventário não servem como fonte arcana para Anyspell.
                    </p>
                  )}
                </div>
              ) : (
                <ul className="grid gap-1.5">
                  {writtenCandidates.map((cand) => {
                    const selectedList =
                      selectedArcaneListByKey[cand.key] ??
                      cand.source.preferredArcaneListId ??
                      cand.arcaneLevels[0]?.listId;
                    const activeLv =
                      cand.arcaneLevels.find((lv) => lv.listId === selectedList) ??
                      cand.arcaneLevels[0];
                    const distinctCircles = new Set(cand.arcaneLevels.map((lv) => lv.circle));
                    const dcPreview = activeLv ? 10 + activeLv.circle + wisdomMod : null;

                    return (
                      <li
                        key={cand.key}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-[#f0e2c0]">{cand.namePt}</span>
                            {activeLv && (
                              <span className="rounded bg-[#2a1d12] px-1.5 py-0 text-[10px] text-[#d4a054]">
                                {ARCANE_LIST_LABEL_PT[activeLv.listId]} {activeLv.circle}º
                              </span>
                            )}
                            <span
                              className={`rounded-full border px-1.5 py-0 text-[9px] ${
                                cand.executable
                                  ? SUPPORT_BADGE_STYLE[cand.support]
                                  : SUPPORT_BADGE_STYLE.manual
                              }`}
                            >
                              {cand.executable
                                ? cand.support === "automated"
                                  ? "Executável"
                                  : cand.support === "partial"
                                    ? "Executável (Parcial)"
                                    : "Rota runtime (Consulta)"
                                : "Manual (GM)"}
                            </span>
                          </div>
                          <p className="text-[10px] text-[#9b866e]">
                            {cand.source.sourceLabel} (não consumida)
                            {dcPreview !== null ? ` · CD ${dcPreview} (SAB)` : ""}
                            {cand.hasSomatic && asfPercent > 0 ? ` · ASF ${asfPercent}%` : ""}
                          </p>
                          {cand.ineligibleReason && (
                            <p className="text-[10px] text-amber-300">{cand.ineligibleReason}</p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {cand.eligible && distinctCircles.size > 1 && (
                            <select
                              aria-label={`Escolher lista arcana para ${cand.namePt}`}
                              value={selectedList ?? ""}
                              onChange={(e) =>
                                setSelectedArcaneListByKey((prev) => ({
                                  ...prev,
                                  [cand.key]: e.target.value as ArcaneSpellListId,
                                }))
                              }
                              className="min-h-9 rounded-lg border border-[#3a2a1c] bg-[#1a130e] px-2 py-1 text-[11px] text-[#f3e6d0]"
                            >
                              {cand.arcaneLevels.map((lv) => (
                                <option key={lv.listId} value={lv.listId}>
                                  {ARCANE_LIST_LABEL_PT[lv.listId]} ({lv.circle}º)
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            disabled={effectiveBusy || !cand.eligible}
                            onClick={() =>
                              void handleConfirmPrepare({
                                domainSlotCircle: spec.domainSlotCircle,
                                spellId: cand.source.spellId,
                                entryId,
                                progressionId,
                                ...(activeLv ? { arcaneListId: activeLv.listId } : {}),
                                sourceKind: cand.source.sourceKind,
                                ...(cand.source.sourceInstanceId
                                  ? { sourceInstanceId: cand.source.sourceInstanceId }
                                  : {}),
                              })
                            }
                            className="min-h-9 rounded-full bg-[#c45c26] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#d66931] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Preparar (15 min)
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <div className="grid gap-2 rounded-lg border border-amber-600/40 bg-[#16110c] p-2.5">
              <p className="text-[11px] text-amber-200">
                Concessão auditada pelo Mestre: registre a origem escrita acessível na cena (ex.: grimório de aliado ou pergaminho da biblioteca).
              </p>
              <label className="grid gap-1 text-[11px] text-[#e6d7be]">
                <span>Origem escrita auditada (obrigatório)</span>
                <input
                  type="text"
                  placeholder="Ex.: Grimório emprestado de Valandil na taverna"
                  value={gmAuditNote}
                  onChange={(e) => setGmAuditNote(e.target.value)}
                  className="min-h-9 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                />
              </label>

              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  aria-label="Buscar magia arcana para Anyspell"
                  placeholder="Buscar magia arcana (PT ou EN)..."
                  value={gmQuery}
                  onChange={(e) => setGmQuery(e.target.value)}
                  className="min-h-9 min-w-[9rem] flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1 text-xs text-[#f3e6d0]"
                />
                <select
                  aria-label="Lista arcana para Anyspell"
                  value={gmArcaneList}
                  onChange={(e) => setGmArcaneList(e.target.value as ArcaneSpellListId)}
                  className="min-h-9 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                >
                  {ARCANE_SPELL_LISTS.map((listId) => (
                    <option key={listId} value={listId}>
                      {ARCANE_LIST_LABEL_PT[listId]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Círculo arcano para Anyspell"
                  value={gmCircleFilter}
                  onChange={(e) => setGmCircleFilter(e.target.value)}
                  className="min-h-9 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                >
                  <option value="all">0º–{spec.maxArcaneCircle}º</option>
                  {Array.from({ length: spec.maxArcaneCircle + 1 }, (_, i) => i).map((c) => (
                    <option key={c} value={String(c)}>
                      {c}º círculo
                    </option>
                  ))}
                </select>
              </div>

              <ul className="grid max-h-56 gap-1.5 overflow-auto pr-1">
                {gmCatalog.key !== gmSearchKey ? (
                  <li className="text-[11px] text-[#9b866e]">Consultando magias arcanas...</li>
                ) : gmCatalog.items.length === 0 ? (
                  <li className="text-[11px] text-[#9b866e]">
                    Nenhuma magia arcana elegível até {spec.maxArcaneCircle}º círculo encontrada.
                  </li>
                ) : (
                  gmCatalog.items.map((item) => {
                    const circle = item.spellLevels?.[gmArcaneList] ?? 0;
                    const executable = isAnyspellArcaneSpellExecutable(item.id, item.support);
                    const canSubmit = gmAuditNote.trim().length >= 3 && !effectiveBusy;
                    return (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-[#f0e2c0]">{item.namePt}</span>
                            <span className="rounded bg-[#2a1d12] px-1.5 py-0 text-[10px] text-[#d4a054]">
                              {ARCANE_LIST_LABEL_PT[gmArcaneList]} {circle}º
                            </span>
                            <span
                              className={`rounded-full border px-1.5 py-0 text-[9px] ${
                                SUPPORT_BADGE_STYLE[item.support]
                              }`}
                            >
                              {executable
                                ? item.support === "automated"
                                  ? "Executável"
                                  : item.support === "partial"
                                    ? "Executável (Parcial)"
                                    : "Rota runtime (Consulta)"
                                : SUPPORT_LEVEL_PT[item.support]?.label ?? "Manual"}
                            </span>
                          </div>
                          <p className="line-clamp-1 text-[10px] text-[#9b866e]">{item.summaryPt}</p>
                        </div>
                        <button
                          type="button"
                          disabled={!canSubmit}
                          title={
                            gmAuditNote.trim().length < 3
                              ? "Preencha a origem escrita auditada acima"
                              : `Preparar ${item.namePt} via ${spec.namePt} (15 min)`
                          }
                          onClick={() =>
                            void handleConfirmPrepare({
                              domainSlotCircle: spec.domainSlotCircle,
                              spellId: item.id,
                              entryId,
                              progressionId,
                              arcaneListId: gmArcaneList,
                              sourceKind: "gm-granted",
                              gmAuditNote: gmAuditNote.trim(),
                            })
                          }
                          className="min-h-9 rounded-full bg-[#c45c26] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#d66931] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Preparar (15 min)
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
