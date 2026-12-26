"use client";

import { useState, type ReactNode } from "react";
import {
  SUPPORT_BADGE_STYLE,
  formatSpellListPt,
  type CompendiumCharacterContext,
} from "@/lib/data/compendium/display";
import { spellMandatoryResourceBlockReason } from "@/lib/rules/spells/runtime-contract";
import { SCHOOL_PT, SUPPORT_LEVEL_PT } from "@/lib/data/compendium/glossary";
import type {
  GrimoireCircleView,
  GrimoirePreparedGroup,
  GrimoirePreparedOccurrence,
  GrimoireProgressionView,
} from "@/lib/game/grimoire-view";

export interface SlotPickerRequest {
  listId: string;
  targetCircle: number;
  slotKind: "normal" | "domain";
  mode: "prepare" | "replace" | "learn" | "scribe";
  replaceTarget?: {
    spellId: string;
    namePt: string;
    storageKey: string;
    occurrenceIndex: number;
  };
}

interface PreparedCircleCardProps {
  progression: GrimoireProgressionView;
  circleView: GrimoireCircleView;
  domainSlotDetails?: ReactNode;
  editable: boolean;
  busy: boolean;
  combatMode: boolean;
  expanded: boolean;
  onToggleExpand?: () => void;
  character?: CompendiumCharacterContext;
  onOpenCompendium: (spellId: string) => void;
  onOpenPicker: (req: SlotPickerRequest) => void;
  onAddCopy: (spellId: string, namePt: string, circle: number) => void;
  onRemoveCopy: (occ: GrimoirePreparedOccurrence) => void;
  onClearCircle: (circle: number) => Promise<boolean>;
  onForgetKnown: (spellId: string, namePt: string) => void;
}

export function PreparedCircleCard({
  progression,
  circleView,
  domainSlotDetails,
  editable,
  busy,
  combatMode,
  expanded,
  onToggleExpand,
  onOpenCompendium,
  onOpenPicker,
  onAddCopy,
  onRemoveCopy,
  onClearCircle,
  onForgetKnown,
}: PreparedCircleCardProps) {
  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null);
  const [confirmClearCircle, setConfirmClearCircle] = useState(false);

  const { circle, dc, capacity } = circleView;
  const isSpontaneous = progression.casting === "spontaneous";
  const isLocked = circleView.occupancyState === "locked";
  const hasDomainSection = capacity.domainCap > 0 || Boolean(circleView.domainOccurrence);
  const canEditPrepare = editable && !combatMode && !isSpontaneous;
  const canEditSpontaneous = editable && !combatMode && isSpontaneous;

  const capacityFormula =
    circle === 0
      ? `Base ${capacity.baseSlots}`
      : [
          `Base ${capacity.baseSlots}`,
          capacity.abilityBonusSlots > 0 ? `Atrib. +${capacity.abilityBonusSlots}` : null,
          capacity.domainCap > 0 ? `Domínio +${capacity.domainCap}` : null,
        ]
          .filter(Boolean)
          .join(" · ");

  return (
    <section
      id={`grimoire-circle-${progression.listId}-${circle}`}
      data-testid={`circle-card-${circle}`}
      aria-label={`${circle}º círculo de ${progression.labelPt}`}
      className={`grid gap-3 rounded-xl border p-3 ${
        circleView.overbooked
          ? "border-red-700/80 bg-[#1c100d]"
          : isLocked
            ? "border-[#2a1f16] bg-[#120d0a]"
            : "border-[#3a2a1c] bg-[#18110c]"
      }`}
    >
      {/* Circle Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-bold uppercase tracking-wide text-[#f0c36a]">
              {circle}º Círculo
            </h4>

            {isLocked ? (
              <span className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-[10px] text-[#9b866e]">
                🔒 Bloqueado (somente consulta)
              </span>
            ) : isSpontaneous ? (
              <>
                <span className="text-xs font-semibold text-[#f3e6d0]">
                  {circleView.knownCount}/{circleView.knownCap} conhecidas
                </span>
                <span className="text-[#7c6a57]">•</span>
                <span className="text-xs text-[#d4a054]">
                  {combatMode && circleView.spontaneousRuntimeRemaining !== null
                    ? `${circleView.spontaneousRuntimeRemaining}/${circleView.spontaneousRuntimeMax ?? circleView.totalCap} espaços restantes`
                    : `${circleView.totalCap} espaços/dia`}
                </span>
              </>
            ) : (
              <>
                <span className="text-xs font-semibold text-[#f3e6d0]">
                  {circleView.totalPrepared}/{circleView.totalCap} preparados
                </span>
                <span className="text-[#7c6a57]">•</span>
                <span
                  className={
                    circleView.overbooked
                      ? "text-xs font-semibold text-red-300"
                      : circleView.totalFree > 0
                        ? "text-xs font-medium text-[#f0c36a]"
                        : "text-xs font-medium text-emerald-300"
                  }
                >
                  {circleView.overbooked
                    ? `⚠ Excesso de ${circleView.normalOverbookedBy + circleView.domainOverbookedBy}`
                    : circleView.totalFree === 0
                      ? "✓ Completo"
                      : `${circleView.totalFree} ${circleView.totalFree === 1 ? "livre" : "livres"}`}
                </span>
                {combatMode && circleView.totalRemaining !== null && (
                  <>
                    <span className="text-[#7c6a57]">•</span>
                    <span className="text-xs font-medium text-emerald-300">
                      {circleView.totalRemaining}{" "}
                      {circleView.totalRemaining === 1 ? "pronta" : "prontas"} /{" "}
                      {circleView.totalSpent ?? 0}{" "}
                      {(circleView.totalSpent ?? 0) === 1 ? "gasta" : "gastas"}
                    </span>
                  </>
                )}
              </>
            )}

            {!isLocked && (
              <>
                <span className="text-[#7c6a57]">•</span>
                <span
                  title={`Origem dos espaços: ${capacityFormula}`}
                  className="text-[11px] text-[#b9a48a]"
                >
                  CD {dc}
                  {Boolean(circleView.dcDelta) && (
                    <span className={circleView.dcDelta! > 0 ? "ml-1 font-semibold text-emerald-300" : "ml-1 font-semibold text-rose-300"}>
                      ({circleView.dcDelta! > 0 ? "+" : ""}{circleView.dcDelta})
                    </span>
                  )}
                </span>
              </>
            )}
          </div>

          {isLocked && capacity.blockedReasonPt && (
            <p className="mt-1 text-[11px] text-[#9b866e]">{capacity.blockedReasonPt}</p>
          )}
          {!isLocked && expanded && (
            <p className="mt-0.5 text-[10px] text-[#8f7b65]">Capacidade: {capacityFormula}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canEditPrepare && expanded && circleView.totalPrepared > 0 && !confirmClearCircle && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmClearCircle(true)}
              className="min-h-[34px] rounded-lg border border-[#3a2a1c] px-2.5 text-[11px] text-[#b9a48a] hover:border-red-700/70 hover:text-red-200 disabled:opacity-40"
            >
              Limpar círculo
            </button>
          )}
          {onToggleExpand && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={onToggleExpand}
              className="min-h-[36px] rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 text-[11px] font-medium text-[#d4a054] hover:border-[#d4a054]"
            >
              {expanded ? "Recolher" : "Expandir"}
            </button>
          )}
        </div>
      </div>

      {/* Inline confirm clear circle */}
      {confirmClearCircle && canEditPrepare && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-800/70 bg-red-950/35 px-3 py-2 text-xs text-red-100">
          <span>
            Remover todas as {circleView.totalPrepared} magias preparadas do {circle}º círculo?
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmClearCircle(false)}
              className="rounded-md border border-[#4a3522] px-2.5 py-1 text-[11px] text-[#e6d7be]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const ok = await onClearCircle(circle);
                if (ok) setConfirmClearCircle(false);
              }}
              className="rounded-md bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-600 disabled:opacity-40"
            >
              Confirmar limpeza
            </button>
          </div>
        </div>
      )}

      {/* Legacy overbook warning (non-destructive!) */}
      {circleView.overbooked && (
        <div
          role="alert"
          className="rounded-lg border border-red-700/70 bg-red-950/40 px-3 py-2 text-xs text-red-200"
        >
          <strong>Sobreocupação detectada:</strong> há {circleView.normalPrepared} magias em{" "}
          {capacity.normalCap} espaços normais
          {circleView.domainOverbookedBy > 0 ? " e excesso no espaço de domínio" : ""}. Nenhuma
          magia foi removida automaticamente — remova o excedente para liberar novos preparos neste
          círculo.
        </div>
      )}

      {/* Body */}
      {expanded && !isLocked && (
        <>
          {isSpontaneous ? (
            /* SPONTANEOUS CASTER CIRCLE BODY */
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
              <div className="grid content-start gap-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-[#d4a054]">
                    Magias conhecidas ({circleView.knownCount}/{circleView.knownCap})
                  </span>
                  {circleView.knownFree > 0 && (
                    <span className="text-[#f0c36a]">
                      {circleView.knownFree}{" "}
                      {circleView.knownFree === 1 ? "vaga conhecida" : "vagas conhecidas"}
                    </span>
                  )}
                </div>

                {circleView.knownSpells.length > 0 ? (
                  <ul className="grid gap-1.5">
                    {circleView.knownSpells.map((spell) => (
                      <li
                        key={spell.spellId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-[#f3e6d0]">{spell.namePt}</span>
                            {spellMandatoryResourceBlockReason(spell.spellId) && <span className="text-amber-200 text-[11px]">{spellMandatoryResourceBlockReason(spell.spellId)}</span>}
                            {spell.school && (
                              <span className="text-[10px] text-[#9b866e]">
                                {SCHOOL_PT[spell.school] ?? spell.school}
                              </span>
                            )}
                            <span
                              className={`rounded-full border px-1.5 py-0 text-[9px] ${SUPPORT_BADGE_STYLE[spell.support]}`}
                            >
                              {SUPPORT_LEVEL_PT[spell.support]?.label ?? spell.support}
                            </span>
                          </div>
                          {spell.summaryPt && (
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-[#9b866e]">
                              {spell.summaryPt}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Consultar magia ${spell.namePt} no compêndio`}
                            onClick={() => onOpenCompendium(spell.spellId)}
                            className="min-h-[36px] min-w-[36px] rounded-lg border border-[#3a2a1c] text-xs text-[#d4a054] hover:border-[#d4a054]"
                          >
                            ⓘ
                          </button>
                          {canEditSpontaneous && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onForgetKnown(spell.spellId, spell.namePt)}
                              className="min-h-[36px] rounded-lg border border-[#3a2a1c] px-2.5 text-[11px] text-[#e07b47] hover:border-[#c45c26] disabled:opacity-40"
                            >
                              Remover
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-lg border border-dashed border-[#3a2a1c] bg-[#140f0c]/60 px-3 py-2.5 text-xs text-[#9b866e]">
                    Nenhuma magia conhecida cadastrada no {circle}º círculo.
                  </p>
                )}

                {canEditSpontaneous && circleView.knownFree > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onOpenPicker({
                        listId: progression.listId,
                        targetCircle: circle,
                        slotKind: "normal",
                        mode: "learn",
                      })
                    }
                    className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-dashed border-[#d4a054]/70 bg-[#1f150e] px-3 py-2 text-left text-xs font-medium text-[#f0c36a] transition hover:border-[#f0c36a] hover:bg-[#2a1c12] disabled:opacity-40"
                  >
                    <span>+ Aprender magia de {circle}º círculo</span>
                    <span className="rounded-full bg-[#2f2014] px-2 py-0.5 text-[10px]">
                      {circleView.knownFree}{" "}
                      {circleView.knownFree === 1 ? "vaga" : "vagas"}
                    </span>
                  </button>
                )}
              </div>

              {/* Separate daily casting slots card for spontaneous casters */}
              <aside className="grid content-start gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
                  Espaços diários
                </div>
                {combatMode && circleView.spontaneousRuntimeRemaining !== null ? (
                  <>
                    <div className="text-lg font-bold text-emerald-300">
                      {circleView.spontaneousRuntimeRemaining}/
                      {circleView.spontaneousRuntimeMax ?? circleView.totalCap}
                    </div>
                    <p className="text-[11px] text-[#b9a48a]">
                      {circleView.spontaneousRuntimeSpent ?? 0} gastos nesta sessão. Use a barra de
                      ações para conjurar qualquer magia conhecida deste círculo.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="text-lg font-bold text-[#f3e6d0]">
                      {circleView.totalCap}/dia
                    </div>
                    <p className="text-[11px] text-[#9b866e]">
                      Conjuração espontânea: espaços compartilhados entre todas as magias conhecidas
                      do {circle}º círculo (sem preparo prévio por cópia).
                    </p>
                  </>
                )}
              </aside>
            </div>
          ) : (
            /* PREPARED CASTER CIRCLE BODY (2 columns on desktop when domain slot exists) */
            <div
              className={`grid gap-3 ${
                hasDomainSection ? "md:grid-cols-[minmax(0,1fr)_minmax(240px,0.72fr)]" : ""
              }`}
            >
              {/* NORMAL SLOTS COLUMN */}
              <div className="grid min-w-0 content-start gap-2">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-[#d4a054]">
                    Espaços normais ({circleView.normalPrepared}/{capacity.normalCap})
                  </span>
                  {combatMode && circleView.normalRemaining !== null ? (
                    <span className="text-emerald-300">
                      {circleView.normalRemaining}{" "}
                      {circleView.normalRemaining === 1 ? "pronta" : "prontas"} ·{" "}
                      {circleView.normalSpent ?? 0}{" "}
                      {(circleView.normalSpent ?? 0) === 1 ? "gasta" : "gastas"}
                    </span>
                  ) : circleView.normalFree > 0 ? (
                    <span className="text-[#f0c36a]">
                      {circleView.normalFree}{" "}
                      {circleView.normalFree === 1 ? "vaga livre" : "vagas livres"}
                    </span>
                  ) : !circleView.overbooked && capacity.normalCap > 0 ? (
                    <span className="text-emerald-300">✓ Completo</span>
                  ) : null}
                </div>

                {circleView.normalGroups.length > 0 && (
                  <ul className="grid gap-1.5">
                    {circleView.normalGroups.map((group) => (
                      <PreparedGroupRow
                        key={`${group.spellId}-${group.nativeCircle}-${group.slotCircle}`}
                        group={group}
                        progression={progression}
                        circleView={circleView}
                        canEdit={canEditPrepare}
                        busy={busy}
                        combatMode={combatMode}
                        detailsOpen={
                          expandedGroupKey === `${group.spellId}:${group.nativeCircle}`
                        }
                        onToggleDetails={() =>
                          setExpandedGroupKey((prev) =>
                            prev === `${group.spellId}:${group.nativeCircle}`
                              ? null
                              : `${group.spellId}:${group.nativeCircle}`,
                          )
                        }
                        onOpenCompendium={onOpenCompendium}
                        onAddCopy={() => onAddCopy(group.spellId, group.namePt, circle)}
                        onRemoveCopy={onRemoveCopy}
                        onReplaceOccurrence={(occ) =>
                          onOpenPicker({
                            listId: progression.listId,
                            targetCircle: circle,
                            slotKind: "normal",
                            mode: "replace",
                            replaceTarget: {
                              spellId: occ.spellId,
                              namePt: occ.namePt,
                              storageKey: occ.storageKey,
                              occurrenceIndex: occ.occurrenceIndex,
                            },
                          })
                        }
                      />
                    ))}
                  </ul>
                )}

                {/* Explicit free normal slot action(s) */}
                {circleView.normalFree > 0 && (
                  canEditPrepare ? (
                    <button
                      type="button"
                      data-testid={`prepare-normal-${circle}`}
                      disabled={busy}
                      onClick={() =>
                        onOpenPicker({
                          listId: progression.listId,
                          targetCircle: circle,
                          slotKind: "normal",
                          mode: "prepare",
                        })
                      }
                      className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-dashed border-[#d4a054]/70 bg-[#1f150e] px-3 py-2 text-left text-xs font-medium text-[#f0c36a] transition hover:border-[#f0c36a] hover:bg-[#2b1d12] disabled:opacity-40"
                    >
                      <span>+ Preparar magia</span>
                      <span className="rounded-full bg-[#2f2014] px-2.5 py-0.5 text-[10px] font-semibold">
                        {circleView.normalFree}{" "}
                        {circleView.normalFree === 1 ? "vaga" : "vagas"}
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center justify-between rounded-lg border border-dashed border-[#3a2a1c] bg-[#140f0c]/70 px-3 py-2 text-xs text-[#9b866e]">
                      <span>Espaços normais vagos</span>
                      <span className="font-medium text-[#d4a054]">
                        {circleView.normalFree}{" "}
                        {circleView.normalFree === 1 ? "vaga" : "vagas"}
                      </span>
                    </div>
                  )
                )}

                {circleView.normalGroups.length === 0 && circleView.normalFree === 0 && (
                  <p className="text-xs text-[#9b866e]">Sem espaços normais neste círculo.</p>
                )}
              </div>

              {/* DOMAIN SLOT COLUMN */}
              {hasDomainSection && (
                <div className="grid min-w-0 content-start gap-2 rounded-xl border border-[#4a3522] bg-[#140f0c] p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                    <span className="font-semibold uppercase tracking-wider text-[#f0c36a]">
                      Domínio ({circleView.domainPrepared}/{capacity.domainCap})
                    </span>
                    <span className="rounded-full border border-[#4a3522] bg-[#221710] px-1.5 py-0 text-[9px] text-[#d4a054]">
                      Reservado
                    </span>
                  </div>

                  {progression.activeDomains.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {progression.activeDomains.map((dom) => (
                        <span
                          key={dom}
                          className="rounded-full border border-[#3a2a1c] bg-[#1c140e] px-2 py-0.5 text-[10px] text-[#c7b398]"
                        >
                          {formatSpellListPt(dom).replace(/^Domínio (?:do |da |das |dos )?/i, "")}
                        </span>
                      ))}
                    </div>
                  )}

                  {circleView.domainOccurrence ? (
                    <div className="grid gap-2 rounded-lg border border-[#5a4129] bg-[#1c130d] p-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-[#3a2714] px-1.5 py-0.5 text-[10px] font-bold text-[#f0c36a]">
                              [D]
                            </span>
                            <span className="font-semibold text-[#f3e6d0]">
                              {circleView.domainOccurrence.namePt}
                            </span>
                            {spellMandatoryResourceBlockReason(circleView.domainOccurrence.spellId) && <span className="text-amber-200 text-[11px]">{spellMandatoryResourceBlockReason(circleView.domainOccurrence.spellId)}</span>}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {circleView.domainOccurrence.metamagic && (
                              <span className="rounded border border-amber-700/60 bg-amber-950/50 px-1.5 py-0 text-[9px] text-amber-100">
                                {circleView.domainOccurrence.metamagic.labelPt} ({circleView.domainOccurrence.metamagic.projectedDurationPt})
                              </span>
                            )}
                            {circleView.domainOccurrence.upcastSlot && (
                              <span className="rounded border border-sky-700/60 bg-sky-950/50 px-1.5 py-0 text-[9px] text-sky-200">
                                {circleView.domainOccurrence.nativeCircle}º → espaço {circle}º
                              </span>
                            )}
                            <span
                              className={`rounded-full border px-1.5 py-0 text-[9px] ${
                                SUPPORT_BADGE_STYLE[circleView.domainOccurrence.support]
                              }`}
                            >
                              {SUPPORT_LEVEL_PT[circleView.domainOccurrence.support]?.label ??
                                circleView.domainOccurrence.support}
                            </span>
                            {combatMode && circleView.domainOccurrence.spent !== null && (
                              <span
                                className={`rounded-full border px-1.5 py-0 text-[9px] font-semibold ${
                                  circleView.domainOccurrence.spent
                                    ? "border-[#4a3a2a] bg-[#18110c] text-[#8f7b65] line-through"
                                    : "border-emerald-700/70 bg-emerald-950/50 text-emerald-200"
                                }`}
                              >
                                {circleView.domainOccurrence.spent ? "Gasta" : "Pronta"}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Consultar magia ${circleView.domainOccurrence.namePt} no compêndio`}
                          onClick={() => onOpenCompendium(circleView.domainOccurrence!.spellId)}
                          className="min-h-[36px] min-w-[36px] shrink-0 rounded-lg border border-[#3a2a1c] text-xs text-[#d4a054] hover:border-[#d4a054]"
                        >
                          ⓘ
                        </button>
                      </div>

                      {domainSlotDetails}
                      {circleView.domainOccurrence.summaryPt && !domainSlotDetails && (
                        <p className="line-clamp-2 text-[11px] text-[#9b866e]">
                          {circleView.domainOccurrence.summaryPt}
                        </p>
                      )}

                      {canEditPrepare && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onOpenPicker({
                                listId: progression.listId,
                                targetCircle: circle,
                                slotKind: "domain",
                                mode: "replace",
                                replaceTarget: {
                                  spellId: circleView.domainOccurrence!.spellId,
                                  namePt: circleView.domainOccurrence!.namePt,
                                  storageKey: circleView.domainOccurrence!.storageKey,
                                  occurrenceIndex: 0,
                                },
                              })
                            }
                            className="min-h-[36px] flex-1 rounded-lg border border-[#d4a054]/60 bg-[#271b11] px-2.5 text-[11px] font-medium text-[#f0c36a] hover:border-[#f0c36a] disabled:opacity-40"
                          >
                            Trocar domínio
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onRemoveCopy(circleView.domainOccurrence!)}
                            className="min-h-[36px] rounded-lg border border-[#3a2a1c] px-2.5 text-[11px] text-[#e07b47] hover:border-[#c45c26] disabled:opacity-40"
                          >
                            Remover
                          </button>
                        </div>
                      )}
                    </div>
                  ) : canEditPrepare ? (
                    <button
                      type="button"
                      data-testid={`prepare-domain-${circle}`}
                      disabled={busy}
                      onClick={() =>
                        onOpenPicker({
                          listId: progression.listId,
                          targetCircle: circle,
                          slotKind: "domain",
                          mode: "prepare",
                        })
                      }
                      className="flex min-h-[48px] items-center justify-between gap-2 rounded-lg border border-dashed border-[#f0c36a]/70 bg-[#22170e] px-3 py-2 text-left text-xs font-medium text-[#f0c36a] transition hover:border-[#f0c36a] hover:bg-[#2d1e12] disabled:opacity-40"
                    >
                      <span>+ Preparar domínio</span>
                      <span className="rounded-full bg-[#362414] px-2 py-0.5 text-[10px]">
                        1 vaga
                      </span>
                    </button>
                  ) : (
                    <div className="rounded-lg border border-dashed border-[#3a2a1c] bg-[#18110c] px-3 py-2 text-xs text-[#9b866e]">
                      Espaço de domínio vago (0/1)
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

interface PreparedGroupRowProps {
  group: GrimoirePreparedGroup;
  progression: GrimoireProgressionView;
  circleView: GrimoireCircleView;
  canEdit: boolean;
  busy: boolean;
  combatMode: boolean;
  detailsOpen: boolean;
  onToggleDetails: () => void;
  onOpenCompendium: (spellId: string) => void;
  onAddCopy: () => void;
  onRemoveCopy: (occ: GrimoirePreparedOccurrence) => void;
  onReplaceOccurrence: (occ: GrimoirePreparedOccurrence) => void;
}

function PreparedGroupRow({
  group,
  circleView,
  canEdit,
  busy,
  combatMode,
  detailsOpen,
  onToggleDetails,
  onOpenCompendium,
  onAddCopy,
  onRemoveCopy,
  onReplaceOccurrence,
}: PreparedGroupRowProps) {
  const canIncrement = canEdit && !busy && circleView.normalFree > 0 && !circleView.overbooked;
  const lastOccurrence = group.occurrences[group.occurrences.length - 1]!;

  return (
    <li className="grid gap-1.5 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-[#f3e6d0]">{group.namePt}</span>
            {spellMandatoryResourceBlockReason(group.spellId) && <span className="text-amber-200 text-[11px]">{spellMandatoryResourceBlockReason(group.spellId)}</span>}
            <span className="rounded-md bg-[#2a1d12] px-1.5 py-0.5 text-[11px] font-bold text-[#f0c36a]">
              ×{group.count}
            </span>
            {group.upcastSlot && (
              <span className="rounded border border-sky-700/60 bg-sky-950/50 px-1.5 py-0 text-[9px] text-sky-200">
                {group.nativeCircle}º → espaço {group.slotCircle}º
              </span>
            )}
            <span
              className={`rounded-full border px-1.5 py-0 text-[9px] ${SUPPORT_BADGE_STYLE[group.support]}`}
            >
              {SUPPORT_LEVEL_PT[group.support]?.label ?? group.support}
            </span>
            {(["persistent-spell", "extend-spell"] as const).map(feat => {
              const count = group.occurrences.filter(occ => occ.metamagic?.kind === feat).length;
              return count > 0 ? <span key={feat} className="rounded border border-amber-700/70 px-1.5 text-[9px] text-amber-200">
                {count} × {feat === "persistent-spell" ? "Persistente (24h)" : "Estendida (×2)"}
              </span> : null;
            })}
            {combatMode && group.availableCount !== null && (
              <span
                className={`rounded-full border px-1.5 py-0 text-[9px] font-semibold ${
                  group.availableCount > 0
                    ? "border-emerald-700/70 bg-emerald-950/50 text-emerald-200"
                    : "border-[#4a3a2a] bg-[#18110c] text-[#8f7b65]"
                }`}
              >
                {group.availableCount} pronta{group.availableCount === 1 ? "" : "s"}
                {(group.spentCount ?? 0) > 0 ? ` · ${group.spentCount} gasta${group.spentCount === 1 ? "" : "s"}` : ""}
              </span>
            )}
          </div>
          {group.summaryPt && (
            <p className="mt-0.5 line-clamp-1 text-[11px] text-[#9b866e]">{group.summaryPt}</p>
          )}
        </div>

        {/* Row controls */}
        <div className="flex flex-wrap items-center justify-end gap-1 sm:shrink-0">
          <button
            type="button"
            aria-label={`Consultar magia ${group.namePt} no compêndio`}
            onClick={() => onOpenCompendium(group.spellId)}
            className="min-h-[36px] min-w-[36px] rounded-lg border border-[#3a2a1c] text-xs text-[#d4a054] hover:border-[#d4a054]"
          >
            ⓘ
          </button>

          {group.count > 1 && (
            <button
              type="button"
              aria-expanded={detailsOpen}
              aria-label={`Ver ${group.count} ocorrências de ${group.namePt}`}
              onClick={onToggleDetails}
              className="min-h-[36px] rounded-lg border border-[#3a2a1c] px-2 text-[10px] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f3e6d0]"
            >
              {detailsOpen ? "Ocultar" : "Cópias"}
            </button>
          )}

          {canEdit && (
            <>
              <button
                type="button"
                disabled={busy}
                aria-label={`Remover uma cópia de ${group.namePt} do ${circleView.circle}º círculo`}
                title="Remover 1 cópia"
                onClick={() => onRemoveCopy(lastOccurrence)}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-[#3a2a1c] bg-[#1d140e] text-sm font-bold text-[#e07b47] hover:border-[#c45c26] disabled:opacity-35"
              >
                −
              </button>
              <button
                type="button"
                disabled={!canIncrement}
                aria-label={`Preparar mais uma cópia de ${group.namePt} no ${circleView.circle}º círculo`}
                title={
                  canIncrement
                    ? `Adicionar +1 cópia (${circleView.normalFree} ${
                        circleView.normalFree === 1 ? "livre" : "livres"
                      })`
                    : circleView.overbooked
                      ? "Remova o excesso do círculo antes de adicionar"
                      : "Sem espaços normais livres neste círculo"
                }
                onClick={onAddCopy}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-[#3a2a1c] bg-[#1d140e] text-sm font-bold text-[#f0c36a] hover:border-[#f0c36a] disabled:opacity-35"
              >
                +
              </button>
              <button
                type="button"
                disabled={busy || circleView.overbooked}
                aria-label={`Trocar ${group.namePt} no ${circleView.circle}º círculo`}
                title="Substituir este espaço por outra magia"
                onClick={() => onReplaceOccurrence(lastOccurrence)}
                className="min-h-[36px] rounded-lg border border-[#3a2a1c] px-2 text-[10px] text-[#c7b398] hover:border-[#d4a054] hover:text-[#f0c36a] disabled:opacity-35"
              >
                Trocar
              </button>
            </>
          )}
        </div>
      </div>

      {/* Expandable individual occurrences list (accessible copy-by-copy inspection/removal) */}
      {detailsOpen && group.occurrences.length > 1 && (
        <ul className="grid gap-1 border-t border-[#2a1f16] pt-1.5 pl-2">
          {group.occurrences.map((occ, idx) => (
            <li
              key={occ.occurrenceKey}
              className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#b9a48a]"
            >
              <span>
                Espaço #{idx + 1} · {occ.namePt}
                {occ.metamagic ? ` · ${occ.metamagic.labelPt} (${occ.metamagic.projectedDurationPt})` : ""}
                {occ.upcastSlot ? ` (${occ.nativeCircle}º → ${occ.slotCircle}º)` : ""}
                {occ.spent !== null ? (occ.spent ? " · Gasta" : " · Pronta") : ""}
              </span>
              {canEdit && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy || circleView.overbooked}
                    onClick={() => onReplaceOccurrence(occ)}
                    className="text-[10px] text-[#d4a054] hover:underline disabled:opacity-40"
                  >
                    Trocar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRemoveCopy(occ)}
                    className="text-[10px] text-[#e07b47] hover:underline disabled:opacity-40"
                  >
                    Remover esta
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
