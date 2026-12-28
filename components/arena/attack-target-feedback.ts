import { weaponMaximumRangeFeet } from "@/lib/rules/equipment-property-runtime/weapon-v7-riders";
import { canUseAttackWhileProne } from "@/lib/rules/combat/engine";
import { formatMeters } from "@/lib/rules/combat/log-text";
import { isGloballyGrappled, isTacticsV2 } from "@/lib/rules/combat/maneuvers";
import { isSlowed } from "@/lib/rules/combat/monster-specials";
import { canAct, hasCondition } from "@/lib/rules/conditions";
import { effectiveAttackReachFeet } from "@/lib/rules/spells/p1a-rules";
import { combatDistanceFeet } from "@/lib/rules/terrain";
import type {
  AttackProfile,
  AttackSequenceSummary,
  CombatAction,
  CombatState,
  Combatant,
} from "@/lib/rules/types";
import { isPositionVisibleInProjection, type ViewerVisionProjection } from "@/lib/rules/vision";
import type { AttackChoice } from "./ActionBar";

export const DEFAULT_EMPTY_ATTACK_TARGETS_MESSAGE = "Nenhum inimigo ao alcance";

function isVisibleLivingEnemy(unit: Combatant): boolean {
  if (hasCondition(unit, "dead") || hasCondition(unit, "dying") || hasCondition(unit, "stable")) {
    return false;
  }
  if (unit.hp < 0) return false;
  if (unit.kind === "monster" && unit.hp <= 0) return false;
  return true;
}

function effectiveMaxRangeFeet(actor: Combatant, attack: AttackProfile,combat:CombatState): number {
  if (attack.kind === "ranged" || attack.kind === "ranged-touch") {
    return weaponMaximumRangeFeet(actor,attack,combat);
  }
  return effectiveAttackReachFeet(actor, attack);
}

/**
 * Calcula uma justificativa honesta quando o modo "Atacar" não possui alvos selecionáveis.
 * Jamais inspeciona, conta ou menciona inimigos ocultos sob Fog of War ou invisibilidade.
 */
export function getEmptyAttackTargetsMessage(input: {
  combat: CombatState | null;
  actor: Combatant | null;
  legal: CombatAction[];
  attackSequence?: AttackSequenceSummary | null;
  vision?: ViewerVisionProjection | null;
  viewerTeam?: Combatant["team"];
  attackChoice?: AttackChoice;
}): string {
  const { combat, actor, legal, attackSequence, vision, viewerTeam, attackChoice } = input;
  if (!combat || !actor) return DEFAULT_EMPTY_ATTACK_TARGETS_MESSAGE;

  const canAttackLegal = legal.some(
    (a) => a.type === "attack" || a.type === "charge" || a.type === "full-attack",
  );

  // 1) Economia de ações e condições próprias do ator (nunca vazam inimigos ocultos)
  if (!canAct(actor)) {
    return "Incapacitado para atacar neste turno";
  }
  if (actor.restraint) {
    return "Preso por amarras: escape antes de atacar";
  }
  if (hasCondition(actor, "pinned")) {
    return "Imobilizado: solte-se antes de atacar";
  }
  if (actor.attacks.length === 0) {
    return "Nenhuma arma ou ataque disponível";
  }
  if (
    hasCondition(actor, "prone") &&
    actor.attacks.every((attack) => !canUseAttackWhileProne(actor, attack))
  ) {
    return "Caído: levante ou troque de arma para atacar";
  }
  if (!canAttackLegal && !attackSequence?.active) {
    if (actor.usedFullRound) {
      return "Ação completa já gasta neste turno";
    }
    if (actor.usedStandard) {
      return "Ação padrão já gasta neste turno";
    }
    if (
      (isSlowed(actor) || hasCondition(actor, "staggered") || hasCondition(actor, "disabled")) &&
      actor.usedMove
    ) {
      return "Ação única do turno já gasta";
    }
  }

  // 2) Diagnóstico exclusivamente sobre inimigos VISÍVEIS ao observador (nunca vaza ocultos!)
  const effectiveViewerTeam = viewerTeam ?? actor.team;
  const visibleEnemies = combat.combatants.filter((unit) => {
    if (unit.team === actor.team) return false;
    if (
      vision?.enabled &&
      !vision.gmTranslucentOverlay &&
      unit.team !== effectiveViewerTeam &&
      !isPositionVisibleInProjection(vision, unit.position, unit.size)
    ) {
      return false;
    }
    return true;
  });

  if (visibleEnemies.length === 0) {
    return DEFAULT_EMPTY_ATTACK_TARGETS_MESSAGE;
  }

  const visibleLiving = visibleEnemies.filter(isVisibleLivingEnemy);
  if (visibleLiving.length === 0) {
    return attackSequence?.pausedAfterTargetDown
      ? "Alvo abatido · nenhum outro inimigo ao alcance"
      : "Alvo abatido · nenhum inimigo vivo ao alcance";
  }

  const candidateAttacks = attackSequence?.active
    ? (() => {
        const ids = new Set(attackSequence.remainingSlots.map((slot) => slot.attackId));
        return actor.attacks.filter((a) => ids.has(a.id) && canUseAttackWhileProne(actor, a));
      })()
    : actor.attacks.filter((a) => canUseAttackWhileProne(actor, a));

  if (candidateAttacks.length === 0) {
    return "Nenhum ataque utilizável nesta condição";
  }

  if (
    isTacticsV2(combat) &&
    isGloballyGrappled(combat, actor.id) &&
    !candidateAttacks.some((a) => a.kind === "natural" || a.light || a.unarmed)
  ) {
    return "Agarrado: exige arma leve ou ataque natural";
  }

  const maxReachFeet = Math.max(
    ...candidateAttacks.map((attack) => effectiveMaxRangeFeet(actor, attack,combat)),
  );
  let minDistanceFeet = Number.POSITIVE_INFINITY;
  for (const enemy of visibleLiving) {
    const dist = combatDistanceFeet(combat, actor, enemy);
    if (dist < minDistanceFeet) minDistanceFeet = dist;
  }

  if (Number.isFinite(minDistanceFeet) && minDistanceFeet > maxReachFeet) {
    return `Fora do alcance (${formatMeters(minDistanceFeet)} · alcance ${formatMeters(maxReachFeet)})`;
  }

  if (canAttackLegal && attackChoice && attackChoice !== "normal") {
    return "Nenhum alvo elegível para este estilo de ataque";
  }

  return "Sem linha de ataque (obstáculo ou cobertura total)";
}
