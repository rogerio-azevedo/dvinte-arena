import { hasIdInCollection } from "./shared";
import type {
  P6HostPrivateResolutionResult,
  P6HostPrivateRollRequirement,
  P6ProjectionPolicy,
  P6PublicRollRequirementDto,
  P6RedactedEventDto,
  P6RedactedResolutionDto,
  P6RedactedTargetOutcomeDto,
} from "./types";

function isEntityVisibleToViewer(
  entityId: string | undefined,
  policy: P6ProjectionPolicy,
  hostPerceivedHint = true,
): boolean {
  if (policy.viewerRole === "gm") return true;
  if (!entityId) return hostPerceivedHint;
  if (policy.viewerActorId && entityId === policy.viewerActorId) return true;
  return hasIdInCollection(policy.viewerPerceivedCombatantIds, entityId);
}

function redactDcAndSrFromText(text: string): string {
  return text
    .replace(/contra CD \d+/gi, "contra CD oculta")
    .replace(/\bCD \d+/gi, "CD oculta")
    .replace(/RM \d+/gi, "RM oculta")
    .replace(/\((\d+) contra \d+\)/gi, "($1 contra RM oculta)");
}

/**
 * Projeta requisitos de rolagem PRIVADOS DO HOST para um DTO seguro por perfil (`gm` vs `player`).
 *
 * - Jogadores nunca recebem pedidos referentes a alvos ocultos / não percebidos.
 * - Com `hideDcFromPlayers: true`, omite `dc`, `effectiveSr` e `touchAc` de NPCs/inimigos.
 */
export function projectP6RollRequirementsForViewer(
  requirements: readonly P6HostPrivateRollRequirement[],
  policy: P6ProjectionPolicy,
): P6PublicRollRequirementDto[] {
  const hideDc = policy.viewerRole === "player" && Boolean(policy.hideDcFromPlayers);
  const out: P6PublicRollRequirementDto[] = [];

  for (const req of requirements) {
    if (req.kind === "damage") {
      if (req.targetId && !isEntityVisibleToViewer(req.targetId, policy, req.perceivedByCaster ?? true)) {
        continue;
      }
      out.push({
        visibility: "viewer-redacted",
        rollKey: req.rollKey,
        kind: "damage",
        spellId: req.spellId,
        ...(req.targetId ? { targetId: req.targetId } : {}),
        formula: req.formula,
        damageType: req.damageType,
        ...(req.sphereIndex !== undefined ? { sphereIndex: req.sphereIndex } : {}),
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
        targetId: req.targetId,
        targetName: req.targetName,
        dcVisibility: hideDc ? "hidden" : "public",
        ...(hideDc ? {} : { effectiveSr: req.effectiveSr }),
      });
      continue;
    }

    if (req.kind === "save") {
      out.push({
        visibility: "viewer-redacted",
        rollKey: req.rollKey,
        kind: "save",
        spellId: req.spellId,
        targetId: req.targetId,
        targetName: req.targetName,
        saveType: req.saveType,
        dcVisibility: hideDc ? "hidden" : "public",
        ...(hideDc ? {} : { dc: req.dc }),
        ...(req.sphereIndex !== undefined ? { sphereIndex: req.sphereIndex } : {}),
      });
      continue;
    }

    if (req.kind === "touch-attack" || req.kind === "crit-confirm") {
      out.push({
        visibility: "viewer-redacted",
        rollKey: req.rollKey,
        kind: req.kind,
        spellId: req.spellId,
        targetId: req.targetId,
        targetName: req.targetName,
        attackKind: req.attackKind,
        dcVisibility: hideDc ? "hidden" : "public",
        ...(hideDc ? {} : { touchAc: req.touchAc }),
        ...(req.sphereIndex !== undefined ? { sphereIndex: req.sphereIndex } : {}),
      });
      continue;
    }

    if (req.kind === "duration") {
      out.push({
        visibility: "viewer-redacted",
        rollKey: req.rollKey,
        kind: "duration",
        spellId: req.spellId,
        targetId: req.targetId,
        targetName: req.targetName,
        formula: req.formula,
      });
      continue;
    }

    out.push({
      visibility: "viewer-redacted",
      rollKey: req.rollKey,
      kind: req.kind,
      spellId: req.spellId,
      targetId: req.targetId,
      targetName: req.targetName,
      ...(req.sphereIndex !== undefined ? { sphereIndex: req.sphereIndex } : {}),
    });
  }

  return out;
}

/**
 * Retorna `true` quando todos os pedidos pendentes de `needs-rolls` pertencem EXCLUSIVAMENTE
 * a alvos ocultos/não percebidos pelo jogador — sinalizando ao orquestrador do host que deve
 * resolvê-los privadamente ANTES de publicar qualquer estado de espera observável ao cliente.
 */
export function hasOnlyHiddenPendingP6Rolls(
  result: P6HostPrivateResolutionResult,
  playerPolicy: P6ProjectionPolicy,
): boolean {
  if (!result.ok || result.status !== "needs-rolls") return false;
  if (result.requiredRolls.length === 0) return false;
  const visible = projectP6RollRequirementsForViewer(result.requiredRolls, {
    ...playerPolicy,
    viewerRole: "player",
  });
  return visible.length === 0;
}

/**
 * Projeta um resultado PRIVADO DO HOST para um DTO seguro (`viewer-redacted`):
 * - Para `"player"`: remove integralmente alvos ocultos, eventos ocultos e `gmHiddenOutcomeCount`/`gmHiddenTargetCount`,
 *   redige CDs/RM quando `hideDcFromPlayers: true` e marca `pending-host` quando só restam rolagens ocultas.
 * - Para `"gm"`: preserva visibilidade integral e contadores privados de alvos ocultos.
 */
export function projectP6ResolutionForViewer(
  result: P6HostPrivateResolutionResult,
  policy: P6ProjectionPolicy,
): P6RedactedResolutionDto {
  if (!result.ok) {
    return {
      ok: false,
      visibility: "viewer-redacted",
      status: result.status,
      code: result.code,
      error: result.error,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      ...(result.missingPrimitives ? { missingPrimitives: result.missingPrimitives } : {}),
    };
  }

  if (result.status === "needs-rolls") {
    const visibleRolls = projectP6RollRequirementsForViewer(result.requiredRolls, policy);
    const onlyHidden = policy.viewerRole === "player" && visibleRolls.length === 0 && result.requiredRolls.length > 0;
    return {
      ok: true,
      visibility: "viewer-redacted",
      status: onlyHidden ? "pending-host" : "needs-rolls",
      spellId: result.spellId,
      shouldSpendSlot: false,
      shouldSpendAction: false,
      requiredRolls: visibleRolls,
      ...(policy.viewerRole === "gm" ? { gmHiddenTargetCount: result.gmHiddenTargetCount } : {}),
    };
  }

  const hideDc = policy.viewerRole === "player" && Boolean(policy.hideDcFromPlayers);
  const targetOutcomes: P6RedactedTargetOutcomeDto[] = [];
  for (const outcome of result.targetOutcomes) {
    if (!isEntityVisibleToViewer(outcome.targetId, policy, outcome.perceivedByCaster)) {
      continue;
    }
    targetOutcomes.push({
      targetId: outcome.targetId,
      targetName: outcome.targetName,
      isAlly: outcome.isAlly,
      isSelf: outcome.isSelf,
      status: outcome.status,
      ...(outcome.damageType ? { damageType: outcome.damageType } : {}),
      finalDamage: outcome.finalDamage,
      ...(outcome.healedAmount !== undefined ? { healedAmount: outcome.healedAmount } : {}),
      ...(outcome.clampedToMinOneHp ? { clampedToMinOneHp: true } : {}),
      ...(outcome.destroyedByBrightLight ? { destroyedByBrightLight: true } : {}),
      conditionsApplied: outcome.conditionsApplied,
    });
  }

  const events: P6RedactedEventDto[] = [];
  for (const ev of result.events) {
    if (policy.viewerRole === "player") {
      if (ev.hiddenFromPlayers) continue;
      if (ev.targetId && !isEntityVisibleToViewer(ev.targetId, policy, true)) continue;
    }
    events.push({
      visibility: "viewer-redacted",
      type: ev.type,
      actorId: ev.actorId,
      ...(ev.targetId ? { targetId: ev.targetId } : {}),
      ...(ev.tag ? { tag: ev.tag } : {}),
      ...(ev.dealt !== undefined ? { dealt: ev.dealt } : {}),
      ...(ev.healed !== undefined ? { healed: ev.healed } : {}),
      messagePt: hideDc && ev.containsSecretDcOrSr ? redactDcAndSrFromText(ev.messagePt) : ev.messagePt,
    });
  }

  return {
    ok: true,
    visibility: "viewer-redacted",
    status: "resolved",
    spellId: result.spellId,
    shouldSpendSlot: true,
    shouldSpendAction: true,
    targetOutcomes,
    ...(result.burnedObscuringMistCells ? { burnedObscuringMistCells: result.burnedObscuringMistCells } : {}),
    ...(result.dispelledDarknessEffects ? { dispelledDarknessEffects: result.dispelledDarknessEffects } : {}),
    events,
    ...(policy.viewerRole === "gm" ? { gmHiddenOutcomeCount: result.gmHiddenOutcomeCount } : {}),
  };
}
