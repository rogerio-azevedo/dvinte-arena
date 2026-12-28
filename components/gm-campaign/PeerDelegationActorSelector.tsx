"use client";

import {
  PC_RESOURCE_LABELS,
  type GmPcResourceKind,
  type GmPcResourcePermissions,
} from "@/lib/game/gm-campaign/pc-control";
import { PEER_DELEGATION_SCOPE_LABELS } from "@/lib/game/gm-campaign/peer-delegation";
import type {
  ControllableActorOption,
  DelegatedActorSheetView,
  OtherActorUrgencyNotice,
} from "@/lib/game/gm-campaign/peer-delegation-projection";

// =========================================================================
// Helpers de rótulos de recursos permitidos
// =========================================================================

export function formatAllowedResourcesSummary(
  perms: GmPcResourcePermissions,
): string[] {
  const active: string[] = [];
  if (perms.allowSpellSlots) active.push("Slots de magia");
  if (perms.allowConsumables) active.push("Consumíveis");
  if (perms.allowDailyAbilities) active.push("Usos diários");
  if (perms.allowArtifactPowers) active.push("Artefatos");
  return active;
}

// =========================================================================
// Seletor de Ator Efetivo (Desktop e Celular)
// =========================================================================

export interface PeerDelegationActorSelectorProps {
  options: readonly ControllableActorOption[];
  selectedActorId: string | null;
  shouldShowSelector: boolean;
  otherActorUrgency: OtherActorUrgencyNotice | null;
  fellBackToOwnHero?: boolean;
  /** Layout compacto adaptado para viewport móvel (ex.: 390px). */
  phone?: boolean;
  disabled?: boolean;
  onSelectActor: (actorId: string) => void;
  onJumpToUrgentActor?: () => void;
}

export function PeerDelegationActorSelector({
  options,
  selectedActorId,
  shouldShowSelector,
  otherActorUrgency,
  fellBackToOwnHero = false,
  phone = false,
  disabled = false,
  onSelectActor,
  onJumpToUrgentActor,
}: PeerDelegationActorSelectorProps) {
  if (!shouldShowSelector || options.length === 0) {
    if (fellBackToOwnHero) {
      return (
        <div
          role="status"
          aria-live="polite"
          data-testid="peer-selector-fallback-notice"
          className="rounded-lg border border-amber-700/50 bg-amber-950/30 px-3 py-1.5 text-[11px] text-amber-200"
        >
          Delegação encerrada. Retornando ao seu personagem.
        </div>
      );
    }
    return null;
  }

  return (
    <section
      aria-label="Seletor de personagem controlado"
      data-testid="peer-actor-selector"
      data-layout={phone ? "mobile" : "desktop"}
      className={`rounded-xl border border-[#d4a054]/50 bg-[#1a120e]/95 text-[#f3e6d0] shadow-lg ${
        phone ? "p-2 text-[11px]" : "p-3 text-xs"
      }`}
    >
      <div
        className={`flex ${
          phone ? "flex-col gap-1.5" : "flex-wrap items-center justify-between gap-2"
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#d4a054]">
            Ator efetivo
          </span>
          <span className="text-[10px] text-[#b9a48a]">
            Escolha manual · iniciativa preservada
          </span>
        </div>

        {otherActorUrgency && (
          <button
            type="button"
            disabled={disabled}
            data-testid="peer-jump-to-urgent-actor"
            onClick={() =>
              onJumpToUrgentActor
                ? onJumpToUrgentActor()
                : onSelectActor(otherActorUrgency.actorId)
            }
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/80 bg-amber-500/20 font-semibold text-amber-200 transition hover:bg-amber-500/30 disabled:opacity-50 ${
              phone ? "w-full px-2.5 py-1.5 text-[11px]" : "px-2.5 py-1 text-[11px]"
            }`}
          >
            <span aria-hidden="true">⚡</span>
            <span>{otherActorUrgency.label}</span>
          </button>
        )}
      </div>

      <div
        role="tablist"
        aria-label="Alternar personagem na Mesa"
        className={`mt-2 ${
          phone
            ? "grid grid-cols-1 gap-1.5 sm:grid-cols-2"
            : "flex flex-wrap items-stretch gap-2"
        }`}
      >
        {options.map((opt) => {
          const isSelected = opt.actorId === selectedActorId;
          const isDelegated = opt.kind === "delegated";
          const allowedExtras = isDelegated
            ? formatAllowedResourcesSummary(opt.allowedResources)
            : [];

          return (
            <button
              key={opt.actorId}
              type="button"
              role="tab"
              aria-selected={isSelected}
              disabled={disabled}
              data-testid={`peer-actor-tab-${opt.actorId}`}
              data-actor-kind={opt.kind}
              onClick={() => onSelectActor(opt.actorId)}
              className={`flex flex-col rounded-xl border text-left transition disabled:opacity-50 ${
                phone ? "w-full px-2.5 py-2" : "min-w-[180px] flex-1 px-3 py-2"
              } ${
                isSelected
                  ? isDelegated
                    ? "border-sky-400 bg-sky-950/50 text-[#f3e6d0] ring-1 ring-sky-400/40"
                    : "border-[#d4a054] bg-[#2e1e12] text-[#f3e6d0] ring-1 ring-[#d4a054]/40"
                  : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#6b4f34] hover:text-[#f3e6d0]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-[#f0c36a]">
                  {opt.label}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {opt.hasPendingReaction && (
                    <span className="rounded-full border border-rose-500/70 bg-rose-950/70 px-1.5 py-0.5 text-[9px] font-semibold text-rose-200">
                      Reação
                    </span>
                  )}
                  {opt.hasPendingRoll && (
                    <span className="rounded-full border border-amber-500/70 bg-amber-950/70 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                      Rolagem
                    </span>
                  )}
                  {opt.isCurrentTurn && (
                    <span className="rounded-full border border-emerald-500/70 bg-emerald-950/70 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200">
                      Turno
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[#b9a48a]">
                {isDelegated ? (
                  <>
                    <span>Dono: {opt.ownerAlias}</span>
                    {opt.lease && (
                      <span>· {PEER_DELEGATION_SCOPE_LABELS[opt.lease.scopeKind]}</span>
                    )}
                    <span className="text-sky-200/90">
                      ·{" "}
                      {allowedExtras.length > 0
                        ? `Extras: ${allowedExtras.join(", ")}`
                        : "Recursos conservadores"}
                    </span>
                  </>
                ) : opt.isDelegatedAway ? (
                  <span className="text-amber-300">
                    Delegado para {opt.delegatedAwayToAlias} (use Retomar controle para agir)
                  </span>
                ) : (
                  <span>Controle próprio completo</span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// =========================================================================
// Badge de Ator Efetivo (para Barra de Ações, Rolagens e Confirmações)
// =========================================================================

export interface PeerDelegationActorBadgeProps {
  option: ControllableActorOption;
  context: "action_bar" | "roll_prompt" | "spend_confirmation";
  compact?: boolean;
}

const CONTEXT_PREFIX: Record<PeerDelegationActorBadgeProps["context"], string> = {
  action_bar: "Agindo como",
  roll_prompt: "Rolando por",
  spend_confirmation: "Gasto vinculado a",
};

export function PeerDelegationActorBadge({
  option,
  context,
  compact = false,
}: PeerDelegationActorBadgeProps) {
  const isDelegated = option.kind === "delegated";

  return (
    <div
      data-testid={`peer-actor-badge-${context}`}
      data-actor-id={option.actorId}
      className={`inline-flex flex-wrap items-center gap-1.5 rounded-lg border font-medium ${
        compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"
      } ${
        isDelegated
          ? "border-sky-500/60 bg-sky-950/50 text-sky-100"
          : "border-[#d4a054]/50 bg-[#261a11] text-[#f3e6d0]"
      }`}
    >
      <span className="text-[#b9a48a]">{CONTEXT_PREFIX[context]}:</span>
      <strong className={isDelegated ? "text-sky-200" : "text-[#f0c36a]"}>
        {option.label}
      </strong>
      {isDelegated && (
        <span className="text-[10px] text-sky-300/90">(dono: {option.ownerAlias})</span>
      )}
    </div>
  );
}

// =========================================================================
// Confirmação de Gasto de Recurso Vinculada ao Ator Efetivo
// =========================================================================

export interface PeerDelegationSpendConfirmationProps {
  option: ControllableActorOption;
  actionLabel: string;
  resourceKind: Exclude<GmPcResourceKind, "none">;
  sessionRevision: number;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function PeerDelegationSpendConfirmation({
  option,
  actionLabel,
  resourceKind,
  sessionRevision,
  busy = false,
  onConfirm,
  onCancel,
}: PeerDelegationSpendConfirmationProps) {
  return (
    <div
      role="alertdialog"
      aria-modal="false"
      aria-label={`Confirmar gasto de recurso para ${option.heroName}`}
      data-testid="peer-spend-confirmation"
      data-actor-id={option.actorId}
      data-revision={String(sessionRevision)}
      className="rounded-xl border border-amber-500/70 bg-[#24160e] p-3 text-xs text-[#f3e6d0] shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PeerDelegationActorBadge option={option} context="spend_confirmation" compact />
        <span className="text-[10px] text-[#b9a48a]">Rev. {sessionRevision}</span>
      </div>

      <p className="mt-2 text-xs text-[#f3e6d0]">
        Confirmar <strong>{actionLabel}</strong> consumindo{" "}
        <span className="text-amber-300">{PC_RESOURCE_LABELS[resourceKind]}</span> de{" "}
        <strong>{option.heroName}</strong>?
      </p>

      <div className="mt-2.5 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[11px] text-[#b9a48a] hover:text-white"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy}
          data-testid="peer-spend-confirm-button"
          onClick={() => void onConfirm()}
          className="rounded-lg bg-[#c45c26] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
        >
          {busy ? "Confirmando..." : `Confirmar para ${option.heroName}`}
        </button>
      </div>
    </div>
  );
}

// =========================================================================
// Ficha de Sessão Restrita do Ator Efetivo (PV, CA, Slots, Condições)
// =========================================================================

export interface PeerDelegationSessionSheetCardProps {
  sheet: DelegatedActorSheetView;
  phone?: boolean;
}

export function PeerDelegationSessionSheetCard({
  sheet,
  phone = false,
}: PeerDelegationSessionSheetCardProps) {
  const isDelegated = sheet.kind === "delegated";
  const extras = formatAllowedResourcesSummary(sheet.allowedResources);

  return (
    <article
      aria-label={`Ficha de sessão de ${sheet.heroName}`}
      data-testid="peer-actor-session-sheet"
      data-actor-id={sheet.actorId}
      className={`rounded-xl border border-[#3a2a1c] bg-[#140f0c] text-[#f3e6d0] ${
        phone ? "p-2.5 text-[11px]" : "p-3 text-xs"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2b1f16] pb-2">
        <div>
          <h4 className="font-semibold text-[#f0c36a]">
            {isDelegated ? `Delegado · ${sheet.heroName}` : `Meu personagem · ${sheet.heroName}`}
          </h4>
          <p className="text-[10px] text-[#b9a48a]">
            Nível {sheet.level} · Desloc. {sheet.speed} pés · Init{" "}
            {sheet.initiativeBonus >= 0 ? `+${sheet.initiativeBonus}` : sheet.initiativeBonus}
            {isDelegated ? ` · Dono: ${sheet.ownerAlias}` : ""}
          </p>
        </div>
        {isDelegated && (
          <span
            data-testid="peer-sheet-readonly-badge"
            className="rounded-full border border-sky-700/60 bg-sky-950/50 px-2 py-0.5 text-[10px] text-sky-200"
          >
            Consulta de combate (sem edição)
          </span>
        )}
      </div>

      {/* Vitais e Defesas */}
      <div className="mt-2 grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-[#2b1f16] bg-[#1a120e] px-2 py-1.5">
          <p className="text-[10px] text-[#b9a48a]">PV</p>
          <p data-testid="peer-sheet-hp" className="font-semibold text-emerald-300">
            {sheet.hp}/{sheet.maxHp}
            {sheet.tempHp > 0 ? ` (+${sheet.tempHp})` : ""}
          </p>
        </div>
        <div className="rounded-lg border border-[#2b1f16] bg-[#1a120e] px-2 py-1.5">
          <p className="text-[10px] text-[#b9a48a]">CA</p>
          <p data-testid="peer-sheet-ac" className="font-semibold text-[#f0c36a]">
            {sheet.ac}{" "}
            <span className="text-[10px] font-normal text-[#b9a48a]">
              (T {sheet.touchAc} / S {sheet.flatFootedAc})
            </span>
          </p>
        </div>
        <div className="rounded-lg border border-[#2b1f16] bg-[#1a120e] px-2 py-1.5">
          <p className="text-[10px] text-[#b9a48a]">TRs</p>
          <p className="font-semibold text-[#f3e6d0]">
            F {sheet.saves.fort >= 0 ? `+${sheet.saves.fort}` : sheet.saves.fort} · R{" "}
            {sheet.saves.ref >= 0 ? `+${sheet.saves.ref}` : sheet.saves.ref} · V{" "}
            {sheet.saves.will >= 0 ? `+${sheet.saves.will}` : sheet.saves.will}
          </p>
        </div>
      </div>

      {/* Slots de magia */}
      {sheet.spellSlots.length > 0 && (
        <div className="mt-2" data-testid="peer-sheet-slots">
          <p className="text-[10px] font-semibold text-[#d4a054]">
            Slots de magia{" "}
            {isDelegated && !sheet.allowedResources.allowSpellSlots
              ? "(bloqueados nesta delegação)"
              : ""}
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {sheet.spellSlots.map((slot) => (
              <span
                key={slot.level}
                className="rounded border border-[#3a2a1c] bg-[#1a120e] px-1.5 py-0.5 text-[10px]"
              >
                C{slot.level}: {slot.remaining}/{slot.max}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Condições ativas */}
      {sheet.conditions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1" data-testid="peer-sheet-conditions">
          {sheet.conditions.map((cond) => (
            <span
              key={cond}
              className="rounded-full border border-amber-700/60 bg-amber-950/40 px-2 py-0.5 text-[10px] text-amber-200"
            >
              {cond}
            </span>
          ))}
        </div>
      )}

      {/* Limites da delegação */}
      {isDelegated && (
        <p className="mt-2 border-t border-[#2b1f16] pt-1.5 text-[10px] text-[#b9a48a]">
          Recursos extras autorizados:{" "}
          <strong className="text-[#f3e6d0]">
            {extras.length > 0 ? extras.join(", ") : "Nenhum (somente combate básico)"}
          </strong>
          . Edição de ficha, loja, transferências e notas privadas permanecem restritas ao dono.
        </p>
      )}
    </article>
  );
}
