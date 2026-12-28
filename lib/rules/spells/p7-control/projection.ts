import type { CombatEvent } from "../../types";
import type {
  P7CastPlan,
  P7HostPrivateResolution,
  P7ProjectedOutcome,
  P7ProjectedPlan,
  P7ProjectedResolution,
  P7ProjectedRollRequirement,
  P7ProjectionPolicy,
  P7RollRequirement,
} from "./types";

function isEntityVisibleToViewer(
  entityId: string | undefined,
  policy: P7ProjectionPolicy,
  hostPerceivedHint = true,
): boolean {
  if (policy.viewerRole === "gm") return true;
  if (!entityId) return hostPerceivedHint;
  if (policy.viewerActorId && entityId === policy.viewerActorId) return true;
  if (policy.viewerPerceivedCombatantIds) {
    if (policy.viewerPerceivedCombatantIds instanceof Set) {
      return policy.viewerPerceivedCombatantIds.has(entityId);
    }
    return (policy.viewerPerceivedCombatantIds as readonly string[]).includes(entityId);
  }
  return hostPerceivedHint;
}

function redactSecretsFromText(text: string): string {
  return text
    .replace(/contra CD \d+/gi, "contra CD oculta")
    .replace(/\bCD \d+/gi, "CD oculta")
    .replace(/RM \d+/gi, "RM oculta")
    .replace(/CA de toque \d+/gi, "CA de toque oculta")
    .replace(/\((\d+) contra \d+\)/gi, "($1 contra valor oculto)");
}

/**
 * Projeta pedidos de rolagem PRIVADOS DO HOST para um DTO seguro por perfil (`gm` vs `player`):
 * - Jogadores NUNCA recebem pedidos referentes a alvos ocultos / não percebidos.
 * - Com `hideDcFromPlayers: true`, omite `dc`, `effectiveSr` e `touchAc` de alvos NPCs/inimigos.
 */
export function projectP7RollRequirementsForViewer(
  requirements: readonly P7RollRequirement[],
  policy: P7ProjectionPolicy,
): P7ProjectedRollRequirement[] {
  const isGm = policy.viewerRole === "gm";
  const hideDc = !isGm && Boolean(policy.hideDcFromPlayers);
  const visibility = isGm ? ("gm-full" as const) : ("viewer-redacted" as const);
  const out: P7ProjectedRollRequirement[] = [];

  for (const req of requirements) {
    if (req.kind === "deafness-miscast") {
      out.push({
        visibility,
        rollKey: req.rollKey,
        kind: req.kind,
        spellId: req.spellId,
        dcVisibility: "public",
      });
      continue;
    }

    if (!isEntityVisibleToViewer(req.targetId, policy, req.perceivedByCaster)) {
      continue;
    }

    if (req.kind === "touch-attack" || req.kind === "crit-confirm") {
      out.push({
        visibility,
        rollKey: req.rollKey,
        kind: req.kind,
        spellId: req.spellId,
        targetId: req.targetId,
        targetName: req.targetName,
        attackKind: req.attackKind,
        dcVisibility: hideDc ? "hidden" : "public",
        ...(hideDc ? {} : { touchAc: req.touchAc }),
      });
      continue;
    }

    if (req.kind === "spell-resistance") {
      out.push({
        visibility,
        rollKey: req.rollKey,
        kind: req.kind,
        spellId: req.spellId,
        targetId: req.targetId,
        targetName: req.targetName,
        dcVisibility: hideDc ? "hidden" : "public",
        ...(hideDc ? {} : { effectiveSr: req.effectiveSr }),
      });
      continue;
    }

    if (req.kind === "save") {
      out.push({
        visibility,
        rollKey: req.rollKey,
        kind: req.kind,
        spellId: req.spellId,
        targetId: req.targetId,
        targetName: req.targetName,
        saveType: req.saveType,
        requiresHumanPlayerRoll: req.requiresHumanPlayerRoll,
        dcVisibility: hideDc ? "hidden" : "public",
        ...(hideDc ? {} : { dc: req.dc }),
      });
      continue;
    }

    // effect-dice
    out.push({
      visibility,
      rollKey: req.rollKey,
      kind: req.kind,
      spellId: req.spellId,
      targetId: req.targetId,
      targetName: req.targetName,
      formula: req.formula,
      dcVisibility: "public",
    });
  }

  return out;
}

/**
 * Retorna `true` quando existem rolagens pendentes no host mas TODAS pertencem exclusivamente
 * a inimigos ocultos (evita vazar existência de inimigo invisível/oculto na UI do jogador).
 */
export function hasOnlyHiddenPendingRolls(
  plan: Pick<P7CastPlan, "rollRequirements">,
  policy: P7ProjectionPolicy,
): boolean {
  if (policy.viewerRole === "gm") return false;
  if (plan.rollRequirements.length === 0) return false;
  return projectP7RollRequirementsForViewer(plan.rollRequirements, policy).length === 0;
}

/**
 * Projeta um `P7CastPlan` para um visualizador (`gm` ou `player`) sem vazamento lateral:
 * - Remove alvos não percebidos de `visibleTargetIds` e `rollRequirements`.
 * - Omite `hdAllocationSummary` de `deep-slumber` para jogadores sempre que qualquer
 *   alvo oculto tiver participado do orçamento de 10 DV (impede inferência de DV oculto).
 */
export function projectP7PlanForViewer(
  plan: P7CastPlan,
  policy: P7ProjectionPolicy,
): P7ProjectedPlan {
  const isGm = policy.viewerRole === "gm";
  const visibility = isGm ? ("gm-full" as const) : ("viewer-redacted" as const);
  const visibleTargets = plan.targets.filter((t) =>
    isEntityVisibleToViewer(t.targetId, policy, t.perceivedByCaster),
  );
  const visibleRolls = projectP7RollRequirementsForViewer(plan.rollRequirements, policy);

  const canExposeHdSummary =
    Boolean(plan.hdAllocationSummary) &&
    (isGm || !plan.hdAllocationSummary!.includesHiddenTarget);

  const visibleFriendlyAllies = plan.friendlyFireAllyIds.filter((id) =>
    isEntityVisibleToViewer(id, policy, true),
  );

  return {
    visibility,
    spellId: plan.spellId,
    actorId: plan.actorId,
    actorName: plan.actorName,
    friendlyFireWarning: visibleFriendlyAllies.length > 0,
    friendlyFireAllyIds: visibleFriendlyAllies,
    visibleTargetIds: visibleTargets.map((t) => t.targetId),
    rollRequirements: visibleRolls,
    hasOnlyHiddenPendingRolls: hasOnlyHiddenPendingRolls(plan, policy),
    ...(canExposeHdSummary && plan.hdAllocationSummary
      ? {
          hdAllocationSummary: {
            totalBudget: plan.hdAllocationSummary.totalBudget,
            spentHd: plan.hdAllocationSummary.spentHd,
            remainingHd: plan.hdAllocationSummary.remainingHd,
          },
        }
      : {}),
    warningsPt: plan.warningsPt,
  };
}

/**
 * Projeta o resultado resolvido para jogador ou GM sem vazamento de inimigo oculto:
 * - Exclui desfechos e eventos ligados a alvos não percebidos na visão `player`.
 * - Redige CD/RM/CA de toque de textos de evento quando `hideDcFromPlayers: true`.
 */
export function projectP7ResolutionForViewer(
  resolution: P7HostPrivateResolution,
  policy: P7ProjectionPolicy,
): P7ProjectedResolution {
  const isGm = policy.viewerRole === "gm";
  const hideDc = !isGm && Boolean(policy.hideDcFromPlayers);
  const visibility = isGm ? ("gm-full" as const) : ("viewer-redacted" as const);

  const visibleOutcomes: P7ProjectedOutcome[] = [];
  const hiddenTargetIds = new Set<string>();

  for (const outcome of resolution.outcomes) {
    const visible = isEntityVisibleToViewer(outcome.targetId, policy, outcome.perceivedByCaster);
    if (!visible) {
      hiddenTargetIds.add(outcome.targetId);
      continue;
    }
    visibleOutcomes.push({
      targetId: outcome.targetId,
      targetName: outcome.targetName,
      status: outcome.status,
      conditionsApplied: outcome.conditionsApplied,
      summaryPt: hideDc ? redactSecretsFromText(outcome.summaryPt) : outcome.summaryPt,
      ...(outcome.behavioralNoticePt ? { behavioralNoticePt: outcome.behavioralNoticePt } : {}),
    });
  }

  const visibleEvents: CombatEvent[] = [];
  for (const ev of resolution.events) {
    if (!isGm && ev.targetId && hiddenTargetIds.has(ev.targetId)) {
      continue;
    }
    visibleEvents.push(
      hideDc ? { ...ev, message: redactSecretsFromText(ev.message) } : ev,
    );
  }

  return {
    visibility,
    spellId: resolution.spellId,
    actorId: resolution.actorId,
    actorName: resolution.actorName,
    miscastByDeafness: resolution.miscastByDeafness,
    outcomes: visibleOutcomes,
    events: visibleEvents,
  };
}
