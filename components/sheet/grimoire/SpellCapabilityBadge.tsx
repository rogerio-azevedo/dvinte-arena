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
  /** Limitações textuais já vindas do catálogo (quando disponíveis). */
  catalogLimitationsPt?: string | null;
  /** Exibe o selo original do catálogo separado do badge de execução (padrão: `true`). */
  showCatalogBadge?: boolean;
  /** Versão compacta de tamanho para linhas densas / mobile 390px / ActionBar. */
  compact?: boolean;
  /** Usa rótulo abreviado opcional (padrão `false`: preserva distinção textual completa). */
  useShortLabel?: boolean;
  /** Exibe motivo explícito inline abaixo dos selos quando bloqueada/indisponível/ritual (padrão: `false`). */
  showReason?: boolean;
  /** `inline` para cards/listas; `panel` para explicação estruturada no verbete do Compêndio. */
  variant?: "inline" | "panel";
  className?: string;
}

/**
 * Componente puro e reutilizável para apresentar separadamente:
 * 1) Selo honesto do catálogo (Automático / Parcial / Mestre / Consulta — derivado do contrato atual)
 * 2) Capacidade efetiva de execução no modo atual (uma das 6 categorias honestas)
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

  const sizeClass = compact ? "px-1.5 py-0 text-[9px]" : "px-2.5 py-0.5 text-[13px] font-medium";
  const shouldShowReason =
    showReason &&
    Boolean(info.blockReasonPt) &&
    (info.category === "component-blocked" ||
      info.category === "combat-route-unavailable" ||
      info.category === "ritual-preparation" ||
      info.route === "glossary-entry");

  return (
    <>
      <span
        className={`inline-flex max-w-full flex-wrap items-center gap-1 ${className}`.trim()}
      >
        {showCatalogBadge && (
          <span
            data-testid="spell-catalog-support-badge"
            data-catalog-support={info.catalogSupport}
            title={`Selo do catálogo: ${info.catalogLabelPt} — ${info.catalogDescriptionPt}`}
            aria-label={`Selo do catálogo: ${info.catalogLabelPt}`}
            className={`rounded-full border ${sizeClass} ${info.catalogBadgeStyle}`}
          >
            {info.catalogLabelPt}
          </span>
        )}
        <span
          data-testid="spell-capability-badge"
          data-capability={info.category}
          data-catalog-support={info.catalogSupport}
          data-spell-id={info.canonicalSpellId}
          data-can-cast-now={info.canCastNow ? "true" : "false"}
          title={info.detailPt}
          className={`inline-flex max-w-full items-center gap-1 rounded-full border ${sizeClass} ${info.badgeStyle}`}
        >
          <span aria-hidden="true">{info.glyph}</span>
          <span className="break-words">{useShortLabel ? info.shortLabelPt : info.labelPt}</span>
        </span>
      </span>
      {shouldShowReason && (
        <p
          data-testid="spell-capability-reason"
          data-capability={info.category}
          className={`w-full basis-full text-[11px] leading-4 ${
            info.category === "component-blocked"
              ? "text-rose-200"
              : info.category === "ritual-preparation"
                ? "text-violet-200"
                : "text-amber-200"
          }`}
        >
          {info.blockReasonPt}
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
      ? "border-rose-700/60 bg-rose-950/30"
      : info.category === "ritual-preparation"
        ? "border-violet-700/60 bg-violet-950/30"
        : info.category === "castable-now"
          ? "border-emerald-700/60 bg-emerald-950/25"
          : info.category === "combat-route-unavailable"
            ? "border-amber-700/60 bg-amber-950/30"
            : info.category === "combat-route-partial"
              ? "border-sky-800/60 bg-sky-950/25"
              : "border-[#3a2a1c] bg-[#140f0c]";

  return (
    <section
      role="note"
      aria-label="Suporte no catálogo e execução no motor"
      data-testid="spell-capability-panel"
      data-capability={info.category}
      data-catalog-support={info.catalogSupport}
      data-spell-id={info.canonicalSpellId}
      className={`grid gap-1.5 rounded-xl border px-3 py-2.5 text-sm leading-[1.5] ${toneClass} ${className ?? ""}`.trim()}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[12px] font-semibold uppercase tracking-wider text-[#d4a054]">
          Execução atual:
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-medium ${info.badgeStyle}`}
        >
          <span aria-hidden="true">{info.glyph}</span>
          <span>{info.labelPt}</span>
        </span>
        <span className="text-[12px] text-[#c5b39a]">
          · Selo do catálogo:{" "}
          <strong className="text-[#f3e6d0]">{info.catalogLabelPt}</strong>
        </span>
      </div>
      <p className="text-sm text-[#e6d7be]">{info.detailPt}</p>
    </section>
  );
}

/**
 * Props prontas e testadas para integração futura na `ActionBar` (pós-P2).
 * Mantém o contrato desacoplado de `components/arena/ActionBar.tsx`: o integrador
 * passa `legalForSpell` e `unavailableReason` já calculados a partir de `getLegalActions`.
 */
export interface ActionBarSpellCapabilityProps {
  spellId: string;
  /** Resultado autoritativo de `getLegalActions` para esta magia/ocorrência no turno atual. */
  legalForSpell: boolean;
  /** Motivo explícito de indisponibilidade quando `!legalForSpell`. */
  unavailableReason?: string | null;
  /** True quando o espaço preparado já foi gasto. */
  slotSpent?: boolean;
  /** Versão compacta para botões da ActionBar (desktop e mobile). */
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
      showCatalogBadge={true}
      compact={compact}
      showReason={showReason}
      className={className}
    />
  );
}

/**
 * Legenda acessível e colapsável explicando a separação entre selo do catálogo
 * e as seis categorias honestas de execução (reutilizável no Grimório e no Compêndio).
 */
export function SpellCapabilityLegend({ className = "" }: { className?: string }) {
  return (
    <div
      data-testid="spell-capability-legend"
      className={`grid gap-2 rounded-xl border border-[#3a2a1c] bg-[#18110c] p-2.5 text-[11px] leading-4 text-[#cbb69a] ${className}`.trim()}
    >
      <p className="text-[#e6d7be]">
        <strong className="text-[#d4a054]">Selo do catálogo ≠ conjuração imediata:</strong> o selo
        original (<em>Automático</em>, <em>Parcial</em> ou <em>Consulta</em>) nunca é promovido por
        mera existência de rota; a etiqueta ao lado informa o suporte efetivo neste modo.
      </p>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {SPELL_CAPABILITY_LEGEND_ITEMS.map((item) => (
          <li key={item.category} className="flex items-start gap-1.5">
            <span
              className={`mt-0.5 shrink-0 rounded-full border px-1.5 py-0 text-[9px] font-medium ${item.badgeStyle}`}
            >
              {item.labelPt}
            </span>
            <span>{item.summaryPt}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
