import { hasIdInCollection } from "./shared";
import type {
  R2HostPrivatePlannedEvent,
  R2HostPrivateResolutionResult,
  R2HostPrivateRollRequirement,
  R2ProjectionPolicy,
  R2PublicRollRequirementDto,
  R2RedactedEventDto,
  R2RedactedObjectOutcomeDto,
  R2RedactedResolutionDto,
  R2RedactedTargetOutcomeDto,
} from "./types";

function isEntityVisibleToViewer(
  entityId: string | undefined,
  policy: R2ProjectionPolicy,
  hostPerceivedHint = true,
): boolean {
  if (policy.viewerRole === "gm") return true;
  if (!entityId) return hostPerceivedHint;
  if (policy.viewerActorId && entityId === policy.viewerActorId) return true;
  return hasIdInCollection(policy.viewerPerceivedCombatantIds, entityId);
}

/**
 * Regra estrita de privacidade de objetos:
 * Visibilidade do portador JAMAIS implica visibilidade do item.
 * Para `"player"`, o `objectId` precisa estar explicitamente em `policy.viewerPerceivedObjectIds`
 * (e, se atendido, o portador também deve ser visível ao viewer).
 */
function isObjectVisibleToViewer(
  objectId: string,
  holderCombatantId: string | undefined,
  policy: R2ProjectionPolicy,
): boolean {
  if (policy.viewerRole === "gm") return true;
  if (!hasIdInCollection(policy.viewerPerceivedObjectIds, objectId)) {
    return false;
  }
  if (holderCombatantId) {
    return isEntityVisibleToViewer(holderCombatantId, policy, false);
  }
  return true;
}

/**
 * Remove números de CD e RM de mensagens textuais quando a política oculta CDs para jogadores.
 */
function redactDcAndSrFromText(text: string): string {
  return text
    .replace(/contra CD \d+/gi, "contra CD oculta")
    .replace(/\bCD \d+/gi, "CD oculta")
    .replace(/contra Resistência \d+/gi, "contra Resistência à Magia")
    .replace(/RM \d+/gi, "RM oculta")
    .replace(/\((\d+) contra \d+\)/gi, "($1 contra RM oculta)");
}

/**
 * Projeta requisitos de rolagem PRIVADOS DO HOST para um DTO seguro por perfil (`gm` vs `player`):
 * - Jogadores nunca recebem pedidos referentes a entidades OU objetos ocultos (mesmo quando o portador é visível!).
 * - Com `hideDcFromPlayers: true`, omite `dc` e `effectiveSr`.
 * - Bônus de TR só é exposto ao GM ou ao próprio dono do ator.
 */
export function projectR2RollRequirementsForViewer(
  requirements: readonly R2HostPrivateRollRequirement[],
  policy: R2ProjectionPolicy,
): R2PublicRollRequirementDto[] {
  const hideDc = policy.viewerRole === "player" && Boolean(policy.hideDcFromPlayers);
  const out: R2PublicRollRequirementDto[] = [];

  for (const req of requirements) {
    if (req.kind === "damage") {
      out.push({
        visibility: "viewer-redacted",
        rollKey: req.rollKey,
        kind: "damage",
        spellId: req.spellId,
        diceCount: req.diceCount,
        dieSides: req.dieSides,
        flatBonus: req.flatBonus,
        formula: req.formula,
        damageCategory: req.damageCategory,
        allowsCritical: false,
      });
      continue;
    }

    // Se o requisito protege um objeto atendido (ex.: Shatter), exige visibilidade explícita do OBJETO!
    if (req.subjectObjectId) {
      if (!isObjectVisibleToViewer(req.subjectObjectId, req.targetId, policy)) {
        continue;
      }
    } else if (!isEntityVisibleToViewer(req.targetId, policy, req.perceivedByCaster)) {
      continue;
    }

    if (req.kind === "spell-resistance") {
      out.push({
        visibility: "viewer-redacted",
        rollKey: req.rollKey,
        kind: "spell-resistance",
        spellId: req.spellId,
        casterId: req.casterId,
        targetId: req.targetId,
        targetName: req.targetName,
        dcVisibility: hideDc ? "hidden" : "public",
        ...(hideDc ? {} : { effectiveSr: req.effectiveSr }),
        naturalAutoApplies: false,
        ...(req.subjectObjectId ? { subjectObjectId: req.subjectObjectId } : {}),
      });
      continue;
    }

    const canSeeBonus =
      policy.viewerRole === "gm" ||
      (policy.viewerActorId !== undefined && req.targetId === policy.viewerActorId);
    out.push({
      visibility: "viewer-redacted",
      rollKey: req.rollKey,
      kind: "save",
      spellId: req.spellId,
      casterId: req.casterId,
      targetId: req.targetId,
      targetName: req.targetName,
      saveType: req.saveType,
      dcVisibility: hideDc ? "hidden" : "public",
      ...(hideDc ? {} : { dc: req.dc }),
      ...(canSeeBonus ? { bonus: req.bonus } : {}),
      effect: req.effect,
      evasionEligible: req.evasionEligible,
      naturalAutoApplies: req.naturalAutoApplies,
      ...(req.subjectObjectId ? { subjectObjectId: req.subjectObjectId } : {}),
    });
  }

  return out;
}

function projectEventForViewer(
  ev: R2HostPrivatePlannedEvent,
  policy: R2ProjectionPolicy,
): R2RedactedEventDto | null {
  if (policy.viewerRole === "player") {
    if (ev.hiddenFromPlayers) return null;
    if (ev.subjectObjectId && !isObjectVisibleToViewer(ev.subjectObjectId, ev.targetId, policy)) {
      return null;
    }
    if (ev.targetId && !isEntityVisibleToViewer(ev.targetId, policy, false)) {
      return null;
    }
  }
  const hideDc = policy.viewerRole === "player" && Boolean(policy.hideDcFromPlayers);
  return {
    visibility: "viewer-redacted",
    type: ev.type,
    ...(ev.actorId ? { actorId: ev.actorId } : {}),
    ...(ev.targetId ? { targetId: ev.targetId } : {}),
    ...(ev.saveType ? { saveType: ev.saveType } : {}),
    ...(ev.dice ? { dice: ev.dice.map((d) => ({ ...d })) } : {}),
    ...(ev.total !== undefined ? { total: ev.total } : {}),
    ...(ev.dealt !== undefined ? { dealt: ev.dealt } : {}),
    ...(ev.hpHealed !== undefined ? { hpHealed: ev.hpHealed } : {}),
    ...(ev.natural ? { natural: ev.natural } : {}),
    ...(!hideDc && ev.dc !== undefined ? { dc: ev.dc } : {}),
    ...(ev.rollSourceId ? { rollSourceId: ev.rollSourceId } : {}),
    ...(ev.manualAdjudication ? { manualAdjudication: true } : {}),
    message: hideDc ? redactDcAndSrFromText(ev.message) : ev.message,
  };
}

/**
 * Indica ao orquestrador do host que um resultado `needs-rolls` contém EXCLUSIVAMENTE pedidos
 * pertencentes a entidades ou objetos ocultos para o viewer informado.
 *
 * CONTRATO INTERNO DO HOST: quando verdadeiro, o host DEVE resolver esses pedidos ocultos
 * internamente (RNG autoritativo / fluxo privado do GM) ANTES de publicar qualquer resposta
 * aos jogadores — nunca exibir espera, spinner ou status `pending-host` ao cliente.
 */
export function hasOnlyHiddenPendingRolls(
  result: R2HostPrivateResolutionResult,
  policy: R2ProjectionPolicy,
): boolean {
  if (!result.ok || result.status !== "needs-rolls") return false;
  if (policy.viewerRole !== "player" || result.requiredRolls.length === 0) return false;
  return projectR2RollRequirementsForViewer(result.requiredRolls, policy).length === 0;
}

/**
 * Projeta qualquer resultado PRIVADO DO HOST de R2 (`Shatter`, `Inflict Mass` ou `Flame Strike`)
 * em um DTO redigido seguro para o perfil do viewer:
 * - Para `"player"`:
 *   - Remove integralmente alvos e objetos ocultos atingidos em área (mesmo objetos ocultos segurados por criatura visível!).
 *   - Nunca expõe `rollRequirements`, eventos, IDs, nomes, contagens (`gmHiddenOutcomeCount`) nem sinais de adjudicação
 *     (`gmAdjudicationRequired` / `status: "partial" | "gm-adjudication"`) originados exclusivamente de objeto oculto
 *     ou de área vazia sem objetos visíveis (retorno neutro indistinguível: `status: "resolved"`, `shouldSpendSlot: true`, `events: []`).
 *   - `status: "pending-host"` é estritamente um contrato interno para o orquestrador do host resolver pedidos
 *     exclusivamente ocultos antes de publicar o resultado final ao jogador (jamais exposto como espera observável).
 *   - Redige CDs/RM quando `hideDcFromPlayers: true`.
 * - Para `"gm"`: mantém visibilidade completa + `gmHiddenOutcomeCount`.
 */
export function projectR2ResolutionForViewer(
  result: R2HostPrivateResolutionResult,
  policy: R2ProjectionPolicy,
): R2RedactedResolutionDto {
  const hideDc = policy.viewerRole === "player" && Boolean(policy.hideDcFromPlayers);
  const dcVisibility: "public" | "hidden" = hideDc ? "hidden" : "public";

  if (!result.ok) {
    return {
      visibility: "viewer-redacted",
      viewerRole: policy.viewerRole,
      ok: false,
      status: result.status,
      code: result.code,
      error: result.error,
      dcVisibility,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      events: [],
    };
  }

  if (result.status === "needs-rolls") {
    const projectedReqs = projectR2RollRequirementsForViewer(result.requiredRolls, policy);
    const hiddenOnlyPending =
      policy.viewerRole === "player" && result.requiredRolls.length > 0 && projectedReqs.length === 0;
    return {
      visibility: "viewer-redacted",
      viewerRole: policy.viewerRole,
      ok: true,
      status: hiddenOnlyPending ? "pending-host" : "needs-rolls",
      spellId: result.spellId,
      actionId: result.frozenPlan.actionId,
      stateRevision: result.frozenPlan.stateRevision,
      ...(hiddenOnlyPending ? {} : { planId: result.frozenPlan.planId }),
      dcVisibility,
      ...(hideDc ? {} : { saveDc: result.origin.saveDc }),
      shouldSpendSlot: false,
      shouldSpendAction: false,
      requiredRolls: projectedReqs,
      events: [],
    };
  }

  const events: R2RedactedEventDto[] = [];
  for (const ev of result.events) {
    const projected = projectEventForViewer(ev, policy);
    if (projected) events.push(projected);
  }

  const outcomes: R2RedactedTargetOutcomeDto[] = [];
  const objectOutcomes: R2RedactedObjectOutcomeDto[] = [];
  let hiddenCount = 0;

  if (result.spellId === "flame-strike") {
    for (const o of result.outcomes) {
      if (!isEntityVisibleToViewer(o.targetId, policy, o.perceivedByCaster)) {
        hiddenCount += 1;
        continue;
      }
      if (policy.viewerRole === "gm" && !o.perceivedByCaster) {
        hiddenCount += 1;
      }
      outcomes.push({
        targetId: o.targetId,
        targetName: o.targetName,
        verdict: o.verdict,
        finalDamage: o.finalDamage,
        ...(o.evasionApplied ? { evasionApplied: o.evasionApplied } : {}),
        fireFinal: o.energyBreakdown.fireFinal,
        divineFinal: o.energyBreakdown.divineFinal,
        isAlly: o.isAlly,
        isSelf: o.isSelf,
        ...(o.save ? { savePassed: o.save.passed, saveTotal: o.save.total } : {}),
        ...(!hideDc && o.save ? { saveDc: o.save.dc } : {}),
        ...(o.sr?.checked ? { srResisted: o.sr.resisted, srTotal: o.sr.total } : {}),
        ...(!hideDc && o.sr?.checked && Number.isFinite(o.sr.effectiveSr) ? { effectiveSr: o.sr.effectiveSr } : {}),
        summaryPt: hideDc ? redactDcAndSrFromText(o.summaryPt) : o.summaryPt,
      });
    }
  } else if (result.spellId === "shatter") {
    if (result.crystallineOutcome) {
      const o = result.crystallineOutcome;
      if (isEntityVisibleToViewer(o.targetId, policy, o.perceivedByCaster)) {
        outcomes.push({
          targetId: o.targetId,
          targetName: o.targetName,
          verdict: o.verdict,
          finalDamage: o.finalDamage,
          ...(o.save ? { savePassed: o.save.passed, saveTotal: o.save.total } : {}),
          ...(!hideDc && o.save ? { saveDc: o.save.dc } : {}),
          ...(o.sr?.checked ? { srResisted: o.sr.resisted, srTotal: o.sr.total } : {}),
          ...(!hideDc && o.sr?.checked && Number.isFinite(o.sr.effectiveSr) ? { effectiveSr: o.sr.effectiveSr } : {}),
          summaryPt: hideDc ? redactDcAndSrFromText(o.summaryPt) : o.summaryPt,
        });
      } else {
        hiddenCount += 1;
      }
    }
    for (const obj of result.objectOutcomes ?? []) {
      if (!isObjectVisibleToViewer(obj.objectId, obj.holderCombatantId, policy)) {
        hiddenCount += 1;
        continue;
      }
      if (policy.viewerRole === "gm" && !obj.perceivedByCaster) {
        hiddenCount += 1;
      }
      objectOutcomes.push({
        objectId: obj.objectId,
        name: obj.name,
        attended: obj.attended,
        ...(obj.holderCombatantId ? { holderCombatantId: obj.holderCombatantId } : {}),
        verdict: obj.verdict,
        applyDestroyMutation: obj.applyDestroyMutation,
        gmAdjudicationRequired: obj.gmAdjudicationRequired,
        summaryPt: hideDc ? redactDcAndSrFromText(obj.summaryPt) : obj.summaryPt,
      });
    }
  } else {
    for (const o of result.outcomes) {
      if (!isEntityVisibleToViewer(o.targetId, policy, o.perceivedByCaster)) {
        hiddenCount += 1;
        continue;
      }
      outcomes.push({
        targetId: o.targetId,
        targetName: o.targetName,
        verdict: o.verdict,
        finalDamage: o.finalDamage,
        finalHealing: o.finalHealing,
        effectiveHpRestored: o.effectiveHpRestored,
        ...(o.save ? { savePassed: o.save.passed, saveTotal: o.save.total } : {}),
        ...(!hideDc && o.save ? { saveDc: o.save.dc } : {}),
        ...(o.sr?.checked ? { srResisted: o.sr.resisted, srTotal: o.sr.total } : {}),
        ...(!hideDc && o.sr?.checked && Number.isFinite(o.sr.effectiveSr) ? { effectiveSr: o.sr.effectiveSr } : {}),
        summaryPt: hideDc ? redactDcAndSrFromText(o.summaryPt) : o.summaryPt,
      });
    }
  }

  // Para Shatter projetado a jogador, recalcula `gmAdjudicationRequired` e `status` ESTRITAMENTE
  // a partir do que o jogador efetivamente vê, evitando sinal de adjudicação vindo só de objeto oculto.
  let projectedStatus: R2RedactedResolutionDto["status"] = result.status;
  let projectedGmAdjudication: boolean | undefined =
    result.spellId === "shatter" ? result.gmAdjudicationRequired : undefined;

  if (policy.viewerRole === "player" && result.spellId === "shatter") {
    const visibleObjNeedsGm = objectOutcomes.some((o) => o.gmAdjudicationRequired);
    const visibleCreatureNeedsGm = Boolean(
      result.crystallineOutcome && outcomes.length > 0 && result.crystallineOutcome.gmAdjudicationRequired,
    );
    // Somente no modo objeto único não modelado (ação direta de adjudicação GM) o jogador vê `gm-adjudication`.
    // Em modo área (`area-brittle-objects`), ausência de objetos visíveis produz retorno neutro indistinguível
    // (quer a área esteja vazia, quer contenha objetos ocultos com/sem metadado ou fora do raio).
    const unmodeledDirectSingleObject =
      result.mode === "single-solid-object" &&
      (result.objectOutcomes?.length ?? 0) === 0 &&
      result.gmAdjudicationRequired;
    projectedGmAdjudication =
      visibleObjNeedsGm || visibleCreatureNeedsGm || unmodeledDirectSingleObject;
    if (!projectedGmAdjudication) {
      projectedStatus = "resolved";
    } else if (visibleObjNeedsGm && objectOutcomes.some((o) => !o.gmAdjudicationRequired)) {
      projectedStatus = "partial";
    } else if (visibleObjNeedsGm) {
      projectedStatus = objectOutcomes.some((o) => o.verdict === "partial-gm-adjudication")
        ? "partial"
        : "gm-adjudication";
    }
  }

  return {
    visibility: "viewer-redacted",
    viewerRole: policy.viewerRole,
    ok: true,
    status: projectedStatus,
    spellId: result.spellId,
    actionId: result.executionReceipt.actionId,
    stateRevision: result.executionReceipt.stateRevision,
    dcVisibility,
    ...(hideDc ? {} : { saveDc: result.origin.saveDc }),
    shouldSpendSlot: result.shouldSpendSlot,
    shouldSpendAction: result.shouldSpendAction,
    ...(result.spellId === "shatter" ? { gmAdjudicationRequired: projectedGmAdjudication } : {}),
    ...(outcomes.length > 0 || result.spellId !== "shatter" ? { outcomes } : {}),
    ...(result.spellId === "shatter" ? { objectOutcomes } : {}),
    events,
    ...(policy.viewerRole === "gm" ? { gmHiddenOutcomeCount: hiddenCount } : {}),
  };
}
