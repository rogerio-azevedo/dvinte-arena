"use client";

import type { StoryDeadCompanionEvaluation } from "@/lib/campaign/companion-return";

export interface DeadCompanionCardProps {
  evaluation: StoryDeadCompanionEvaluation;
  busy?: boolean;
  onOpenReturnOptions: (companionId: string) => void;
}

/**
 * Cartão isolado de companheiro animal morto para o painel "Preparar grupo" (desktop 1280px e mobile 390px).
 * Exibe estado temporal/legado, aviso de que descanso não ressuscita, resumo honesto das rotas e CTA explícito.
 */
export function DeadCompanionCard({
  evaluation,
  busy = false,
  onOpenReturnOptions,
}: DeadCompanionCardProps) {
  const { companion, legacyAssessment } = evaluation;
  const isLegacyUnverified = legacyAssessment.requiresExplicitValidation;
  const isReplaced = Boolean(evaluation.alreadyReplacedByName);

  return (
    <article
      data-testid={`dead-companion-card-${companion.id}`}
      aria-label={`Companheiro morto: ${companion.name}`}
      className="min-w-0 max-w-full space-y-2 rounded-xl border border-[#7c2d23]/65 bg-[#18100d] p-2.5 text-xs text-[#e6d7be]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p className="break-words font-semibold text-[#f3e6d0]">
            🐾 {companion.name}{" "}
            <span className="text-[10px] font-normal text-[#b9a48a]">
              (Companheiro de {evaluation.ownerHeroName})
            </span>
          </p>
          <p className="text-[10px] text-[#cbb699]">
            {evaluation.elapsedSinceDeathLabelPt} · {evaluation.bodyStateLabelPt}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <span className="rounded-full border border-[#a8382b]/70 bg-[#3a1410] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#ffb3a7]">
            Morto
          </span>
          {isLegacyUnverified && (
            <span className="rounded-full border border-amber-500/60 bg-amber-950/60 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
              Validação legada pendente
            </span>
          )}
          {isReplaced && (
            <span className="rounded-full border border-[#6e563a]/70 bg-[#241a12] px-2 py-0.5 text-[10px] text-[#d4b68c]">
              Substituído por {evaluation.alreadyReplacedByName}
            </span>
          )}
        </div>
      </div>

      <p className="text-[11px] text-[#d4b68c]">{evaluation.cardStatusSummaryPt}</p>
      <p className="text-[10px] text-[#9e8a73]">{evaluation.restDoesNotResurrectNoticePt}</p>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <span className="text-[10px] text-[#b9a48a]">
          Causa: <strong className="font-medium text-[#e6d7be]">{evaluation.deathCauseLabelPt}</strong>
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => onOpenReturnOptions(companion.id)}
          className={`rounded-full px-3 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
            isLegacyUnverified
              ? "border border-amber-400/70 bg-amber-950/70 text-amber-100 hover:bg-amber-900/75"
              : evaluation.anyRouteCurrentlyEligible
                ? "border border-emerald-500/65 bg-emerald-950/65 text-emerald-100 hover:bg-emerald-900/75"
                : "border border-[#7c4d3a]/70 bg-[#291914] text-[#f3d1c8] hover:border-[#d4a054]"
          }`}
        >
          {evaluation.primaryCtaLabelPt}
        </button>
      </div>
    </article>
  );
}
