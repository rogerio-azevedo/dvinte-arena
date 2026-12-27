import { deepFreeze } from "./planner";
import {
  R4_DIVINE_WORDS_CONTRACT_VERSION,
  type DivineWordEffectKind,
  type DivineWordProposal,
  type DivineWordResolution,
  type ProjectedDivineWordProposal,
  type ProjectedDivineWordResolution,
  type ProjectedResolvedTarget,
  type ProjectedTargetPlan,
  type ProjectionAudience,
  type ViewerPerceptionByActorId,
} from "./types";

/**
 * Projeção segura por audiência para propostas R4-A (Fog of War / alvo desconhecido sem vazamento):
 * - `"gm-host"`: recebe visão autoritativa completa.
 * - `"caster-player"` / `"observer-player"`: observer requires a host viewer-local perception map; absent means no targets.
 *   1. Omite completamente alvos não percebidos (`knownToCaster === false`), sem expor ID,
 *      nome, contagem ou existência na área de dispersão.
 *   2. Para alvos percebidos com ficha/atributos desconhecidos, redige DV, tendência, RM,
 *      faixa de DV e plano natal, expondo apenas campos explicitamente divulgados. Status agregado é host-managed; resultados puros não são observações confirmadas.
 */
export function projectDivineWordProposalForAudience(
  proposal: DivineWordProposal,
  audience: ProjectionAudience,
  viewerPerception?: ViewerPerceptionByActorId,
): ProjectedDivineWordProposal {
  if (audience === "gm-host") {
    const targets: ProjectedTargetPlan[] = proposal.targets.map((t) => ({
      actorId: t.actorId,
      publicLabelPt: t.labelPt,
      isCasterSelf: t.isCasterSelf,
      knowledgeState: "full-host",
      alignment: t.effectiveTargetAlignment,
      effectiveTargetHd: t.effectiveTargetHd,
      hdBand: t.hdBand,
      targetSr: t.spellResistance.targetSr,
      statusSummaryPt:
        t.status === "unaffected"
          ? t.unaffectedReasonPt ?? "Não afetado."
          : t.mainPackageReasonPt,
    }));

    return deepFreeze({
      contractVersion: R4_DIVINE_WORDS_CONTRACT_VERSION,
      proposalId: proposal.proposalId,
      spellId: proposal.spellId,
      audience,
      status: proposal.status,
      targets,
      publicSummaryPt: `Proposta autoritativa (${proposal.spellSpec.nameEn}): status '${proposal.status}', ${targets.length} alvo(s) avaliado(s).`,
    });
  }

  const visibleTargets: ProjectedTargetPlan[] = [];
  for (const t of proposal.targets) {
    const isSelfForCaster = audience === "caster-player" && t.isCasterSelf;
    const perception = audience === "observer-player"
      ? viewerPerception?.[t.actorId]
      : t.perception;
    if (!isSelfForCaster && !perception?.knownToCaster) {
      // Nunca vazar existência, ID, nome ou contagem de alvos ocultos na dispersão
      continue;
    }

    const disclosed = perception?.disclosedToPlayers ?? {};
    const revealAlignment = isSelfForCaster || disclosed.alignment === true;
    const revealHd = isSelfForCaster || disclosed.hitDice === true;
    const revealSr = isSelfForCaster || disclosed.spellResistance === true;
    const hasAnyDisclosed =
      isSelfForCaster ||
      disclosed.alignment === true ||
      disclosed.hitDice === true ||
      disclosed.creatureType === true ||
      disclosed.spellResistance === true ||
      disclosed.planarOrigin === true;

    const statusSummaryPt = "Aguardando resolução autoritativa.";

    visibleTargets.push({
      actorId: t.actorId,
      publicLabelPt: isSelfForCaster
        ? t.labelPt
        : perception?.publicLabelPt ?? "Criatura desconhecida",
      isCasterSelf: t.isCasterSelf,
      knowledgeState: hasAnyDisclosed ? "known-partial" : "unknown-stats",
      alignment: revealAlignment ? t.effectiveTargetAlignment : undefined,
      effectiveTargetHd: revealHd ? t.effectiveTargetHd : undefined,
      hdBand: revealHd ? t.hdBand : undefined,
      targetSr: revealSr ? t.spellResistance.targetSr : undefined,
      statusSummaryPt,
    });
  }

  return deepFreeze({
    contractVersion: R4_DIVINE_WORDS_CONTRACT_VERSION,
    proposalId: proposal.proposalId,
    spellId: proposal.spellId,
    audience,
    // Do not expose an aggregate status dependent on hidden target adjudication.
    status: "host-managed",
    targets: visibleTargets,
    publicSummaryPt: "Proposta gerenciada pelo Mestre; nenhum efeito ainda aplicado.",
  });
}

export function projectDivineWordResolutionForAudience(
  resolution: DivineWordResolution,
  audience: ProjectionAudience,
): ProjectedDivineWordResolution {
  // Pure resolution is a host proposal, not a committed combat observation.
  // A hidden target can stall all phases; even visible result/count differences
  // would reveal it. Only the future authoritative state may expose observations.
  if (audience !== "gm-host") {
    return deepFreeze({
      contractVersion: R4_DIVINE_WORDS_CONTRACT_VERSION,
      proposalId: resolution.proposalId,
      spellId: resolution.spellId,
      audience,
      status: "host-managed",
      targets: [],
      publicSummaryPt: "Resolução gerenciada pelo Mestre; resultado depende do estado confirmado.",
    });
  }
  const projectedTargets: ProjectedResolvedTarget[] = [];

  for (const t of resolution.targets) {
    const observableEffectKinds: DivineWordEffectKind[] = t.mainEffects
      .filter((e) => e.status === "applied-in-proposal")
      .map((e) => e.kind);

    const observedBanishment: ProjectedResolvedTarget["observedBanishment"] =
      t.banishment.status === "banished-in-proposal"
        ? "banished"
        : t.banishment.status === "awaiting-sr" || t.banishment.status === "awaiting-will-save"
          ? "pending"
          : t.banishment.status === "negated-by-will-save" ||
              t.banishment.status === "resisted-by-sr" ||
              t.banishment.status === "blocked-by-dimensional-anchor" ||
              t.banishment.status === "immune"
            ? "resisted-or-unaffected"
            : "none";

    const observedStatus: ProjectedResolvedTarget["observedStatus"] =
      t.status === "unaffected"
        ? "unaffected"
        : t.status === "resisted-by-sr"
          ? "resisted-by-sr"
          : t.status === "partially-pending-rolls"
            ? "pending"
            : t.status === "requires-adjudication" || t.status === "invalid-roll-input"
              ? "adjudication"
              : observableEffectKinds.length > 0 || observedBanishment === "banished"
                ? "affected"
                : "unaffected";

    projectedTargets.push({
      actorId: t.actorId,
      publicLabelPt: t.labelPt,
      isCasterSelf: t.isCasterSelf,
      knowledgeState: "full-host",
      observedStatus,
      observableEffectKinds,
      observedBanishment,
    });
  }

  return deepFreeze({
    contractVersion: R4_DIVINE_WORDS_CONTRACT_VERSION,
    proposalId: resolution.proposalId,
    spellId: resolution.spellId,
    audience,
    status: resolution.status,
    targets: projectedTargets,
    publicSummaryPt: `Resolução de proposta (${resolution.spellId}): status '${resolution.status}', ${projectedTargets.length} alvo(s).`,
  });
}
