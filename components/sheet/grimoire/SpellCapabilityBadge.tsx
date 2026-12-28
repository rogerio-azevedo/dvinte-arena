"use client";

import type { SupportLevel } from "@/lib/data/compendium/schema";
import {
  resolveSpellCapability,
  SPELL_CAPABILITY_LEGEND_ITEMS,
  type SpellCapabilityPresentation,
  type SpellCapabilitySurface,
} from "./spellCapability";

export interface SpellCapabilityBadgeProps {
  spellId: string;
  /** Selo armazenado em snapshot antigo ou payload do compêndio (nunca promovido nem confiado para rota). */
  snapshotSupport?: SupportLevel;
  /** Superfície de exibição. */
  surface?: SpellCapabilitySurface;
  /**
   * Autorização efetiva vinda exclusivamente de `getLegalActions` + estado/slot.
   * Omitir em superfícies sem avaliação legal (Grimório, Compêndio, SlotPicker).
   */
  legalActionAuthorized?: boolean;
  /** Espaço/ocorrência já gasto no combate/sessão atual. */
  slotSpent?: boolean;
  /** Motivo explícito de indisponibilidade contextual (ex.: "Exige Magia Natural", "Ação padrão gasta"). */
  contextBlockedReason?: string | null;
  /** Limitações textuais já vindas do catálogo (complementam sem substituir a distinção rota/ação legal). */
  catalogLimitationsPt?: string | null;
  /** Exibe o selo original do catálogo separado do badge de execução (padrão: `true`). */
  showCatalogBadge?: boolean;
  /** Versão compacta (mínimo 11px) para linhas densas / mobile 390px / ActionBar. */
  compact?: boolean;
  /** Usa rótulo abreviado opcional (padrão `false`: preserva distinção textual completa). */
  useShortLabel?: boolean;
  /** Exibe motivo/nota visível inline abaixo dos selos quando aplicável (padrão: `false`). */
  showReason?: boolean;
  /** `inline` para cards/listas (100% não interativo, seguro dentro de `<button>`); `panel` para o verbete do Compêndio. */
  variant?: "inline" | "panel";
  className?: string;
}

/**
 * Componente puro e reutilizável (sem controles interativos internos, seguro dentro de `<button>`)
 * para apresentar separadamente:
 * 1) Selo honesto do catálogo (Automático / Parcial / Mestre / Consulta — derivado do contrato atual)
 * 2) Capacidade efetiva de execução no modo atual (uma das 6 categorias honestas), com texto útil acessível sem depender de hover/title.
 */
export function SpellCapabilityBadge({
  spellId,
  snapshotSupport,
  surface = "grimoire",
  legalActionAuthorized,
  slotSpent = false,
  contextBlockedReason,
  catalogLimitationsPt,
  showCatalogBadge = true,
  compact = false,
  useShortLabel = false,
  showReason = false,
  variant = "inline",
  className = "",
}: SpellCapabilityBadgeProps) {
  const info = resolveSpellCapability({
    spellId,
    snapshotSupport,
    surface,
    legalActionAuthorized,
    slotSpent,
    contextBlockedReason,
    catalogLimitationsPt,
  });

  if (variant === "panel") {
    return <SpellCapabilityPanel info={info} className={className} />;
  }

  const sizeClass = compact
    ? "px-2 py-0.5 text-[11px] leading-4 font-medium"
    : "px-2.5 py-0.5 text-[13px] leading-5 font-medium";
  const visibleText = info.blockReasonPt ?? info.visibleNotePt;
  const shouldShowReason = showReason && Boolean(visibleText);
  const shouldShowInlineLimitations = showReason && Boolean(info.catalogLimitationsPt);
  const srOnlyDetail = shouldShowReason
    ? null
    : shouldShowInlineLimitations
      ? info.detailPt
      : info.accessibleDetailPt;

  return (
    <>
      <span
        className={`inline-flex min-w-0 max-w-full flex-wrap items-center gap-1.5 ${className}`.trim()}
      >
        {showCatalogBadge && (
          <span
            data-testid="spell-catalog-support-badge"
            data-catalog-support={info.catalogSupport}
            title={`Selo do catálogo: ${info.catalogLabelPt} — ${info.catalogDescriptionPt}`}
            className={`inline-flex min-w-0 max-w-full items-center rounded-full border whitespace-normal break-words ${sizeClass} ${info.catalogBadgeStyle}`}
          >
            <span className="sr-only">Selo do catálogo: </span>
            <span className="min-w-0 break-words">{info.catalogLabelPt}</span>
          </span>
        )}
        <span
          data-testid="spell-capability-badge"
          data-capability={info.category}
          data-catalog-support={info.catalogSupport}
          data-spell-id={info.canonicalSpellId}
          data-can-cast-now={info.canCastNow ? "true" : "false"}
          title={info.accessibleDetailPt}
          className={`inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border whitespace-normal break-words ${sizeClass} ${info.badgeStyle}`}
        >
          <span aria-hidden="true">{info.glyph}</span>
          <span className="min-w-0 break-words">
            {useShortLabel ? info.shortLabelPt : info.labelPt}
          </span>
          {srOnlyDetail && <span className="sr-only"> — {srOnlyDetail}</span>}
        </span>
      </span>
      {shouldShowReason && (
        <p
          data-testid="spell-capability-reason"
          data-capability={info.category}
          className={`min-w-0 w-full basis-full break-words text-[11px] leading-4 ${
            info.category === "component-blocked"
              ? "text-rose-200"
              : info.category === "ritual-preparation"
                ? "text-violet-200"
                : info.category === "exploration-route-partial"
                  ? "text-teal-200"
                  : info.category === "combat-route-partial"
                  ? "text-sky-200/95"
                  : "text-amber-200"
          }`}
        >
          {visibleText}
        </p>
      )}
      {shouldShowInlineLimitations && (
        <p
          data-testid="spell-capability-limitations"
          className="min-w-0 w-full basis-full break-words text-[11px] leading-4 text-amber-200/95"
        >
          <strong className="font-semibold text-amber-100">Limitações do catálogo:</strong>{" "}
          {info.catalogLimitationsPt}
        </p>
      )}
    </>
  );
}

function SpellCapabilityPanel({
  info,
  className,
}: {
  info: SpellCapabilityPresentation;
  className?: string;
}) {
  const toneClass =
    info.category === "component-blocked"
      ? "border-rose-700/65 bg-rose-950/35"
      : info.category === "ritual-preparation"
        ? "border-violet-700/65 bg-violet-950/35"
        : info.category === "castable-now"
          ? "border-emerald-700/65 bg-emerald-950/30"
          : info.category === "combat-route-unavailable"
            ? "border-amber-700/65 bg-amber-950/35"
            : info.category === "exploration-route-partial"
              ? "border-teal-700/65 bg-teal-950/30"
              : info.category === "combat-route-partial"
              ? "border-sky-700/65 bg-sky-950/30"
              : "border-[#4a3522] bg-[#140f0c]";

  return (
    <section
      role="note"
      aria-label="Suporte no catálogo e execução no motor"
      data-testid="spell-capability-panel"
      data-capability={info.category}
      data-catalog-support={info.catalogSupport}
      data-spell-id={info.canonicalSpellId}
      className={`grid min-w-0 gap-2 rounded-xl border px-3 py-2.5 text-sm leading-[1.5] ${toneClass} ${className ?? ""}`.trim()}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#f0c36a]">
          Execução atual:
        </span>
        <span
          className={`inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-normal break-words ${info.badgeStyle}`}
        >
          <span aria-hidden="true">{info.glyph}</span>
          <span className="min-w-0 break-words">{info.labelPt}</span>
        </span>
        <span className="min-w-0 break-words text-xs text-[#d6c5ae]">
          · Selo do catálogo:{" "}
          <strong className="text-[#f3e6d0]">{info.catalogLabelPt}</strong>
        </span>
      </div>
      <p data-testid="spell-capability-detail" className="min-w-0 break-words text-sm text-[#f0e2c8]">
        {info.detailPt}
      </p>
      {info.catalogLimitationsPt && (
        <p
          data-testid="spell-capability-limitations"
          className="min-w-0 break-words border-t border-[#3a2a1c]/80 pt-1.5 text-sm text-amber-100"
        >
          <strong className="text-amber-200">Escopo de automação (catálogo):</strong>{" "}
          {info.catalogLimitationsPt}
        </p>
      )}
    </section>
  );
}

/**
 * Props prontas e testadas para integração futura na `ActionBar` (pós-P2).
 * Mantém o contrato desacoplado de `components/arena/ActionBar.tsx`: o integrador
 * passa `legalForSpell` e `unavailableReason` já calculados a partir de `getLegalActions`.
 * Não introduz controles interativos internos (seguro dentro de `<button>`).
 */
export interface ActionBarSpellCapabilityProps {
  spellId: string;
  /** Resultado autoritativo de `getLegalActions` para esta magia/ocorrência no turno atual. */
  legalForSpell: boolean;
  /** Motivo explícito de indisponibilidade quando `!legalForSpell`. */
  unavailableReason?: string | null;
  /** True quando o espaço preparado já foi gasto. */
  slotSpent?: boolean;
  /** Limitações textuais do catálogo quando disponíveis (complementam sem substituir a distinção legal). */
  catalogLimitationsPt?: string | null;
  /** Versão compacta (mínimo 11px) para botões da ActionBar (desktop e mobile). */
  compact?: boolean;
  /** Exibe motivo de bloqueio/indisponibilidade inline abaixo dos selos. */
  showReason?: boolean;
  className?: string;
}

export function ActionBarSpellCapabilityBadge({
  spellId,
  legalForSpell,
  unavailableReason,
  slotSpent = false,
  catalogLimitationsPt,
  compact = true,
  showReason = false,
  className,
}: ActionBarSpellCapabilityProps) {
  return (
    <SpellCapabilityBadge
      spellId={spellId}
      surface="action-bar"
      legalActionAuthorized={legalForSpell}
      slotSpent={slotSpent}
      contextBlockedReason={unavailableReason}
      catalogLimitationsPt={catalogLimitationsPt}
      showCatalogBadge={true}
      compact={compact}
      showReason={showReason}
      className={className}
    />
  );
}

/**
 * Legenda acessível e colapsável explicando a separação entre selo do catálogo
 * e as seis categorias honestas de execução (reutilizável no Grimório e no Compêndio,
 * com layout empilhado sem `shrink-0` para evitar overflow em 390px).
 */
export function SpellCapabilityLegend({ className = "" }: { className?: string }) {
  return (
    <div
      data-testid="spell-capability-legend"
      className={`grid min-w-0 gap-2.5 rounded-xl border border-[#4a3522] bg-[#18110c] p-3 text-xs leading-5 text-[#e6d7be] ${className}`.trim()}
    >
      <p className="min-w-0 break-words text-xs leading-5 text-[#f3e6d0]">
        <strong className="text-[#f0c36a]">Selo do catálogo ≠ conjuração imediata:</strong> o selo
        original (<em>Automático</em>, <em>Parcial</em> ou <em>Consulta</em>) nunca é promovido por
        mera existência de rota; a etiqueta ao lado informa o suporte efetivo neste modo.
      </p>
      <ul className="grid min-w-0 gap-2 sm:grid-cols-2">
        {SPELL_CAPABILITY_LEGEND_ITEMS.map((item) => (
          <li
            key={item.category}
            className="flex min-w-0 flex-col items-start gap-1 rounded-lg border border-[#2f2217] bg-[#140f0c]/85 p-2"
          >
            <span
              className={`inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-4 font-medium whitespace-normal break-words ${item.badgeStyle}`}
            >
              <span aria-hidden="true">{item.glyph}</span>
              <span className="min-w-0 break-words">{item.labelPt}</span>
            </span>
            <span className="min-w-0 break-words text-[11px] leading-4 text-[#d6c5ae]">
              {item.summaryPt}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
