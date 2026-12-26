"use client";

import { useState } from "react";
import { ABILITY_NAME_PT, formatSpellListPt } from "@/lib/data/compendium/display";
import type {
  GrimoireMetamagicCapability,
  GrimoireProgressionView,
} from "@/lib/game/grimoire-view";

export type GrimoireViewMode = "prepare" | "known" | "spellbook" | "catalog" | "combat";

interface GrimoireOverviewProps {
  progressions: readonly GrimoireProgressionView[];
  activeProgression: GrimoireProgressionView;
  onSelectProgression: (listId: string) => void;
  mode: GrimoireViewMode;
  onSelectMode: (mode: GrimoireViewMode) => void;
  editable: boolean;
  busy: boolean;
  hasRuntimeSnapshot: boolean;
  runtimeRound?: number;
  runtimeSource?: "combat" | "session";
  metamagic: GrimoireMetamagicCapability;
  expandedLayout?: boolean;
  onToggleExpandedLayout?: () => void;
  onRestKeepPrepared: () => Promise<boolean>;
  onRestClearPrepared: (listId: string) => Promise<boolean>;
}

export function GrimoireOverview({
  progressions,
  activeProgression,
  onSelectProgression,
  mode,
  onSelectMode,
  editable,
  busy,
  hasRuntimeSnapshot,
  runtimeRound,
  runtimeSource,
  metamagic,
  expandedLayout,
  onToggleExpandedLayout,
  onRestKeepPrepared,
  onRestClearPrepared,
}: GrimoireOverviewProps) {
  const [confirmingRest, setConfirmingRest] = useState(false);

  const runtimeLabel = runtimeSource === "session" ? "Em sessão" : "Em combate";
  const isSpontaneous = activeProgression.casting === "spontaneous";
  const abilityModStr =
    activeProgression.spellAbilityMod >= 0
      ? `+${activeProgression.spellAbilityMod}`
      : String(activeProgression.spellAbilityMod);

  const modeTabs: { id: GrimoireViewMode; label: string }[] = isSpontaneous
    ? [
        { id: "known", label: "Conhecidas" },
        { id: "catalog", label: "Catálogo" },
        ...(hasRuntimeSnapshot ? [{ id: "combat" as const, label: runtimeLabel }] : []),
      ]
    : [
        { id: "prepare", label: editable ? "Preparar" : "Preparadas" },
        ...(activeProgression.usesSpellbook
          ? [{ id: "spellbook" as const, label: `Grimório (${activeProgression.totalSpellbookCount})` }]
          : []),
        { id: "catalog", label: "Catálogo" },
        ...(hasRuntimeSnapshot ? [{ id: "combat" as const, label: runtimeLabel }] : []),
      ];

  const hasAnyMetamagicFeat =
    metamagic.hasExtendSpell || metamagic.hasPersistentSpell || metamagic.hasDivineMetamagic;

  return (
    <header
      data-testid="grimoire-overview-header"
      className="z-20 grid gap-2.5 rounded-xl border border-[#4a3522] bg-[#140f0c]/95 p-3 backdrop-blur-sm sm:sticky sm:top-0"
    >
      {/* Top row: Title, Class/NC/Ability, Layout expand + Rest */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-bold uppercase tracking-widest text-[#f0c36a]">
              Grimório
            </h3>
            <span className="text-xs font-semibold text-[#f3e6d0]">
              {activeProgression.labelPt}
            </span>
            <span className="rounded-full border border-[#3a2a1c] bg-[#1d140e] px-2 py-0.5 text-[10px] text-[#d4a054]">
              NC {activeProgression.casterLevel}
            </span>
            <span className="text-[11px] text-[#b9a48a]">
              {ABILITY_NAME_PT[activeProgression.spellAbility]} {activeProgression.spellAbilityScore}{" "}
              ({abilityModStr})
            </span>
            <span className="rounded-full border border-[#3a2a1c] bg-[#18110c] px-2 py-0.5 text-[10px] text-[#9b866e]">
              {isSpontaneous ? "Espontânea" : "Preparada"}
            </span>
          </div>

          {/* Primary KPI line: 2-second scan of capacity / remaining */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {isSpontaneous ? (
              <>
                <span className="font-semibold text-[#f3e6d0]">
                  Conhecidas {activeProgression.totalKnownCount}/{activeProgression.totalKnownCap}
                </span>
                <span className="text-[#9b866e]">•</span>
                <span className="text-[#d4a054]">
                  {activeProgression.totalCap} espaços/dia
                </span>
                {hasRuntimeSnapshot && activeProgression.totalRuntimeRemaining !== null && (
                  <>
                    <span className="text-[#9b866e]">•</span>
                    <span className="font-medium text-emerald-300">
                      {activeProgression.totalRuntimeRemaining} restantes {runtimeSource === "session" ? "na sessão" : "em combate"}
                    </span>
                  </>
                )}
              </>
            ) : (
              <>
                <span className="font-semibold text-[#f3e6d0]">
                  Preparados {activeProgression.totalPrepared}/{activeProgression.totalCap}
                </span>
                <span className="text-[#9b866e]">•</span>
                <span
                  className={
                    activeProgression.totalFree > 0
                      ? "font-medium text-[#f0c36a]"
                      : "font-medium text-emerald-300"
                  }
                >
                  {activeProgression.totalFree === 0
                    ? "0 livres (completo)"
                    : `${activeProgression.totalFree} ${
                        activeProgression.totalFree === 1 ? "livre" : "livres"
                      }`}
                </span>
                {activeProgression.hasDomainSlots && (
                  <>
                    <span className="text-[#9b866e]">•</span>
                    <span className="text-[11px] text-[#d4a054]">
                      Domínio {activeProgression.totalDomainPrepared}/{activeProgression.totalDomainCap}
                    </span>
                  </>
                )}
                {activeProgression.totalOverbookedCircles > 0 && (
                  <span className="rounded-full border border-red-700/70 bg-red-950/60 px-2 py-0.5 text-[10px] font-semibold text-red-200">
                    ⚠ {activeProgression.totalOverbookedCircles}{" "}
                    {activeProgression.totalOverbookedCircles === 1
                      ? "círculo sobreocupado"
                      : "círculos sobreocupados"}
                  </span>
                )}
              </>
            )}

            {/* Runtime status pill — honesto: nunca inventa gasto fora de sessão */}
            {hasRuntimeSnapshot ? (
              <span className="rounded-full border border-emerald-700/60 bg-emerald-950/40 px-2 py-0.5 text-[10px] text-emerald-200">
                {runtimeLabel}{runtimeRound ? ` · Rodada ${runtimeRound}` : ""}
                {!isSpontaneous && activeProgression.totalRuntimeRemaining !== null
                  ? ` · ${activeProgression.totalRuntimeRemaining} ${
                      activeProgression.totalRuntimeRemaining === 1 ? "pronta" : "prontas"
                    } / ${activeProgression.totalRuntimeSpent ?? 0} ${
                      (activeProgression.totalRuntimeSpent ?? 0) === 1 ? "gasta" : "gastas"
                    }`
                  : ""}
              </span>
            ) : (
              <span className="rounded-full border border-[#3a2a1c] bg-[#18110c] px-2 py-0.5 text-[10px] text-[#9b866e]">
                Preparo cadastrado
              </span>
            )}
          </div>
        </div>

        {/* Right actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          {onToggleExpandedLayout && (
            <button
              type="button"
              onClick={onToggleExpandedLayout}
              aria-pressed={Boolean(expandedLayout)}
              className="hidden min-h-[36px] items-center rounded-lg border border-[#3a2a1c] bg-[#1b130e] px-2.5 text-[11px] font-medium text-[#d4a054] transition hover:border-[#d4a054] lg:inline-flex"
            >
              {expandedLayout ? "Mostrar ficha lateral" : "Expandir grimório"}
            </button>
          )}
          {editable && !isSpontaneous && !hasRuntimeSnapshot && (
            <button
              type="button"
              disabled={busy}
              aria-expanded={confirmingRest}
              onClick={() => setConfirmingRest((v) => !v)}
              className="min-h-[44px] rounded-lg border border-[#4a3522] bg-[#221812] px-3 text-xs font-medium text-[#f0c36a] transition hover:border-[#f0c36a] disabled:opacity-40 sm:min-h-[36px]"
            >
              Descanso
            </button>
          )}
        </div>
      </div>

      {/* Multiclass progression selector */}
      {progressions.length > 1 && (
        <div
          role="group"
          aria-label="Selecionar lista de classe conjuradora"
          className="flex flex-wrap items-center gap-1.5 border-t border-[#2a1f16] pt-2"
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9b866e]">
            Listas:
          </span>
          {progressions.map((prog) => {
            const selected = prog.listId === activeProgression.listId;
            return (
              <button
                key={prog.listId}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectProgression(prog.listId)}
                className={`min-h-[36px] rounded-full border px-3 text-[11px] font-medium transition ${
                  selected
                    ? "border-[#c45c26] bg-[#c45c26] text-white"
                    : "border-[#3a2a1c] bg-[#18110c] text-[#d4c2a8] hover:border-[#d4a054]"
                }`}
              >
                {prog.labelPt} · NC {prog.casterLevel}
                {prog.casting === "prepared"
                  ? ` (${prog.totalPrepared}/${prog.totalCap})`
                  : ` (${prog.totalKnownCount}/${prog.totalKnownCap})`}
              </button>
            );
          })}
        </div>
      )}

      {/* Mode selector tabs */}
      <div
        role="tablist"
        aria-label="Modos do Grimório"
        className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2a1f16] pt-2"
      >
        <div className="flex flex-wrap gap-1.5">
          {modeTabs.map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectMode(tab.id)}
                className={`min-h-[40px] rounded-full px-3 text-xs font-medium transition sm:min-h-[32px] ${
                  active
                    ? "bg-[#c45c26] text-white"
                    : "border border-[#3a2a1c] bg-[#18110c] text-[#c7b398] hover:border-[#d4a054] hover:text-[#f3e6d0]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Honest metamagic capabilities indicator (ready for DMM/Extend integration) */}
        {(hasAnyMetamagicFeat || metamagic.greaterTurningPerDay > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#b9a48a]">
            {metamagic.hasExtendSpell && (
              <span className="rounded-full border border-[#4a3522] bg-[#1d140e] px-2 py-0.5 text-[#e6c88c]">
                Estender (+1)
              </span>
            )}
            {metamagic.hasPersistentSpell && (
              <span className="rounded-full border border-[#4a3522] bg-[#1d140e] px-2 py-0.5 text-[#e6c88c]">
                Persistente (+6)
              </span>
            )}
            {metamagic.greaterTurningPerDay > 0 && (
              <span className="rounded-full border border-amber-700/50 bg-amber-950/30 px-2 py-0.5 text-amber-200"
                title="Cada Expulsão Maior usa uma tentativa normal além desta reserva solar.">
                Expulsão Maior · {metamagic.greaterTurningRemaining !== null
                  ? `${metamagic.greaterTurningRemaining}/${metamagic.greaterTurningPerDay}`
                  : `${metamagic.greaterTurningPerDay}/dia`}
              </span>
            )}
            {metamagic.hasDivineMetamagic && (
              <span
                title="DMM: opções executáveis disponíveis na barra de combate para magias divinas homologadas. Metamagia convencional: escolha a opção específica no preparo de um slot normal ajustado."
                className="rounded-full border border-amber-700/50 bg-amber-950/30 px-2 py-0.5 text-amber-200"
              >
                DMM
                {metamagic.divineMetamagicFeatId === "persistent-spell"
                  ? " (Persistente)"
                  : metamagic.divineMetamagicFeatId === "extend-spell"
                    ? " (Estender)"
                    : ""}
                {metamagic.turnUndeadPerDay > 0
                  ? ` · Expulsar ${
                      metamagic.turnUndeadRemaining !== null
                        ? `${metamagic.turnUndeadRemaining}/${metamagic.turnUndeadPerDay}`
                        : `${metamagic.turnUndeadPerDay}/dia`
                    }`
                  : ""}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Explicit Rest confirmation drawer (never resets on single click or tab open) */}
      {confirmingRest && editable && !isSpontaneous && (
        <div
          role="region"
          aria-label="Opções de descanso do grimório"
          className="grid gap-2 rounded-xl border border-[#d4a054]/50 bg-[#1c130d] p-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-[#f0c36a]">
              Descanso longo — {activeProgression.labelPt}
            </p>
            <button
              type="button"
              onClick={() => setConfirmingRest(false)}
              className="text-[11px] text-[#9b866e] hover:text-[#f3e6d0]"
            >
              Cancelar
            </button>
          </div>
          <p className="text-[11px] text-[#b9a48a]">
            Escolha se deseja manter a lista atual preparada para o próximo dia ou limpar todos os{" "}
            {activeProgression.totalPrepared} espaços preparados de {activeProgression.labelPt}{" "}
            para reorganizar do zero.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const ok = await onRestKeepPrepared();
                if (ok) setConfirmingRest(false);
              }}
              className="min-h-[44px] rounded-lg border border-emerald-700/70 bg-emerald-950/40 px-3 text-xs font-medium text-emerald-200 hover:border-emerald-500 disabled:opacity-40 sm:min-h-[36px]"
            >
              Manter preparo atual
            </button>
            <button
              type="button"
              disabled={busy || activeProgression.totalPrepared === 0}
              onClick={async () => {
                const ok = await onRestClearPrepared(activeProgression.listId);
                if (ok) setConfirmingRest(false);
              }}
              className="min-h-[44px] rounded-lg border border-red-800/70 bg-red-950/40 px-3 text-xs font-medium text-red-200 hover:border-red-500 disabled:opacity-40 sm:min-h-[36px]"
            >
              Limpar todo o preparo ({activeProgression.totalPrepared})
            </button>
          </div>
          {activeProgression.activeDomains.length > 0 && (
            <p className="text-[10px] text-[#9b866e]">
              Domínios ativos mantidos:{" "}
              {activeProgression.activeDomains.map(formatSpellListPt).join(" · ")}.
            </p>
          )}
        </div>
      )}
    </header>
  );
}
