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

function isObjectVisibleToViewer(
  objectId: string,
  holderCombatantId: string | undefined,
  policy: R2ProjectionPolicy,
): boolean {
  if (policy.viewerRole === "gm") return true;
  if (holderCombatantId) {
    return isEntityVisibleToViewer(holderCombatantId, policy, false);
  }
  return hasIdInCollection(policy.viewerPerceivedObjectIds, objectId);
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
 * - Jogadores nunca recebem pedidos referentes a entidades ocultas/não percebidas.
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

    if (!isEntityVisibleToViewer(req.targetId, policy, req.perceivedByCaster)) {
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
 * Projeta qualquer resultado PRIVADO DO HOST de R2 (`Shatter`, `Inflict Mass` ou `Flame Strike`)
 * em um DTO redigido seguro para o perfil do viewer:
 * - Para `"player"`: remove integralmente alvos ocultos atingidos por área (sem nome, ID, posição,
 *   DC ou contagem de ocultos) e redige CDs/RM quando `hideDcFromPlayers: true`.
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
    return {
      visibility: "viewer-redacted",
      viewerRole: policy.viewerRole,
      ok: true,
      status: "needs-rolls",
      spellId: result.spellId,
      actionId: result.frozenPlan.actionId,
      stateRevision: result.frozenPlan.stateRevision,
      planId: result.frozenPlan.planId,
      dcVisibility,
      ...(hideDc ? {} : { saveDc: result.origin.saveDc }),
      shouldSpendSlot: false,
      shouldSpendAction: false,
      requiredRolls: projectR2RollRequirementsForViewer(result.requiredRolls, policy),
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

  return {
    visibility: "viewer-redacted",
    viewerRole: policy.viewerRole,
    ok: true,
    status: result.status,
    spellId: result.spellId,
    actionId: result.executionReceipt.actionId,
    stateRevision: result.executionReceipt.stateRevision,
    dcVisibility,
    ...(hideDc ? {} : { saveDc: result.origin.saveDc }),
    shouldSpendSlot: result.shouldSpendSlot,
    shouldSpendAction: result.shouldSpendAction,
    ...(result.spellId === "shatter" ? { gmAdjudicationRequired: result.gmAdjudicationRequired } : {}),
    ...(outcomes.length > 0 || result.spellId !== "shatter" ? { outcomes } : {}),
    ...(result.spellId === "shatter" ? { objectOutcomes } : {}),
    events,
    // Jamais expor contagem de ocultos para jogadores (evita oráculo de presença).
    ...(policy.viewerRole === "gm" ? { gmHiddenOutcomeCount: hiddenCount } : {}),
  };
}
