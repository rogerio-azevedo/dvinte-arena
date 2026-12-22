import { abilityModifier, SIZE_ATTACK_MOD } from "@/lib/rules/character";
import { canAct, hasCondition, isOutOfFight } from "@/lib/rules/conditions";
import { parseDice } from "@/lib/rules/dice";
import {
  applyAction,
  canChargeFrom,
  currentActor,
  getLegalActions,
  publicAc,
  wouldFlank,
} from "@/lib/rules/combat/engine";
import { hasFeat } from "@/lib/rules/combat/feats";
import {
  canTripTarget,
  effectiveAbilityScore,
  escapeArtistModifier,
  findAdhesiveAbility,
  findConstrictAbility,
  findImprovedGrabAbility,
  grappleModifier,
  holdsByGrappler,
  holdsOnTarget,
  isGloballyGrappled,
  isTacticsV2,
  tripAttackerBonus,
  tripDefenderBonus,
} from "@/lib/rules/combat/maneuvers";
import { distanceFeet, pathCostFeet } from "@/lib/rules/grid";
import { getSpell } from "@/lib/rules/spells/catalog";
import type {
  AiDifficulty,
  AttackProfile,
  CombatAction,
  CombatState,
  Combatant,
  TacticalProfile,
} from "@/lib/rules/types";

export interface TacticalOptions {
  difficulty?: AiDifficulty;
}

export interface ScoredAction {
  action: CombatAction;
  score: number;
  reasons: string[];
}

type Cunning = "mindless" | "animal" | "simple" | "smart";

function cunning(actor: Combatant): Cunning {
  if (actor.intelligence <= 0) return "mindless";
  if (actor.intelligence <= 2) return "animal";
  if (actor.intelligence < 8) return "simple";
  return "smart";
}

function resolveProfile(actor: Combatant): TacticalProfile {
  if (actor.tacticalProfile) return actor.tacticalProfile;
  const level = cunning(actor);
  if (level === "mindless") return "mindless";
  if (actor.spells.some((s) => s.remaining > 0)) return "caster";
  if (
    actor.abilitiesSpec?.some(
      (a) => a.effect.kind === "improved-grab" || a.effect.kind === "adhesive",
    )
  ) {
    return "controller";
  }
  if (actor.attacks.some((a) => a.trip) && level === "animal") return "pack";
  if (actor.size === "large" || actor.size === "huge" || actor.size === "gargantuan") {
    return "brute";
  }
  if (actor.speed >= 40) return "skirmisher";
  return "soldier";
}

function averageDiceExpr(expr: string): number {
  try {
    const parsed = parseDice(expr);
    return (parsed.count * (parsed.sides + 1)) / 2 + parsed.bonus;
  } catch {
    const match = expr.match(/(\d+)d(\d+)/);
    if (!match) return 4;
    return (Number(match[1]) * (Number(match[2]) + 1)) / 2;
  }
}

export function expectedAttackDamage(actor: Combatant, attack: AttackProfile | undefined): number {
  if (!attack) return 3;
  const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
  const strMod = abilityModifier(effectiveAbilityScore(actor, "str"));
  const strBonus = ranged
    ? 0
    : attack.strMultiplier !== undefined && strMod >= 0
      ? Math.floor(strMod * attack.strMultiplier)
      : strMod;
  const base = Math.max(1, averageDiceExpr(attack.damage) + attack.damageBonus + strBonus);
  const extra = attack.extraDamage ? averageDiceExpr(attack.extraDamage.dice) : 0;
  return base + extra;
}

function estimateHitProbability(
  state: CombatState,
  actor: Combatant,
  attack: AttackProfile,
  target: Combatant,
  opts: { charge?: boolean; penalty?: number } = {},
): number {
  const ranged = attack.kind === "ranged" || attack.kind === "ranged-touch";
  const strMod = abilityModifier(effectiveAbilityScore(actor, "str"));
  const dexMod = abilityModifier(effectiveAbilityScore(actor, "dex"));
  const ability = ranged ? dexMod : hasFeat(actor, "weapon-finesse") && attack.finesse && dexMod > strMod ? dexMod : strMod;
  const flank = !ranged && wouldFlank(state, actor, actor.position, target) ? 2 : 0;
  const charge = opts.charge ? 2 : 0;
  const bonus =
    actor.bab +
    ability +
    SIZE_ATTACK_MOD[actor.size] +
    attack.attackBonus +
    flank +
    charge +
    (opts.penalty ?? 0);
  const ac = publicAc(target, state);
  const needed = ac - bonus;
  const hitsOn = Math.max(1, Math.min(19, 21 - needed));
  return hitsOn / 20;
}

/** Probabilidade exata (sem RNG) de vencer um teste oposto d20+A vs d20+B com desempate pelo maior bônus. */
export function opposedWinProbability(actorBonus: number, targetBonus: number): number {
  let wins = 0;
  for (let a = 1; a <= 20; a++) {
    for (let b = 1; b <= 20; b++) {
      const ta = a + actorBonus;
      const tb = b + targetBonus;
      if (ta > tb) wins += 1;
      else if (ta === tb) {
        if (actorBonus > targetBonus) wins += 1;
        else if (actorBonus === targetBonus) wins += 0.5;
      }
    }
  }
  return wins / 400;
}

function livingEnemies(state: CombatState, actor: Combatant): Combatant[] {
  const fighting = state.combatants.filter(
    (c) => c.team !== actor.team && !isOutOfFight(c) && c.hp >= 0,
  );
  if (fighting.length > 0) return fighting;
  return state.combatants.filter(
    (c) =>
      c.team !== actor.team &&
      c.hp > 0 &&
      !hasCondition(c, "dead") &&
      !hasCondition(c, "dying") &&
      !hasCondition(c, "stable"),
  );
}

function effectiveReach(actor: Combatant): number {
  const melee = actor.attacks
    .filter((a) => a.kind !== "ranged" && a.kind !== "ranged-touch")
    .map((a) => a.reachFeet);
  return Math.max(actor.reachFeet, ...melee, 5);
}

function targetPriorityValue(target: Combatant, difficulty: AiDifficulty, level: Cunning): number {
  let value = 1;
  if (level === "mindless") return value;
  const hpRatio = target.maxHp > 0 ? target.hp / target.maxHp : 1;
  if (hpRatio <= 0.35) value += difficulty === "explorer" ? 0.15 : 0.45;
  if (
    (level === "smart" || difficulty === "heroic" || difficulty === "nightmare") &&
    target.casterLevel > 0
  ) {
    value += difficulty === "nightmare" ? 0.55 : 0.3;
  }
  return value;
}

function difficultyWeights(difficulty: AiDifficulty): {
  flank: number;
  focus: number;
  control: number;
  multiLimb: number;
} {
  if (difficulty === "explorer") {
    return { flank: 0.5, focus: 0.6, control: 0.65, multiLimb: 0.3 };
  }
  if (difficulty === "heroic") {
    return { flank: 1.25, focus: 1.25, control: 1.2, multiLimb: 1.25 };
  }
  if (difficulty === "nightmare") {
    return { flank: 1.45, focus: 1.45, control: 1.4, multiLimb: 1.6 };
  }
  return { flank: 1, focus: 1, control: 1, multiLimb: 1 };
}

function actionTieBreakKey(action: CombatAction): string {
  const dest = action.destination ? `${action.destination.x},${action.destination.y}` : "";
  const seq = action.sequence
    ? action.sequence.map((s) => `${s.slotId}:${s.targetId}:${s.grabIntent ?? ""}`).join("|")
    : "";
  return [
    action.type,
    action.targetId ?? "",
    action.attackId ?? "",
    action.spellId ?? "",
    action.holdId ?? "",
    action.escapeMethod ?? "",
    action.grabIntent ?? "",
    action.style ?? "",
    dest,
    seq,
  ].join("#");
}

function scoreAttackHitValue(
  state: CombatState,
  actor: Combatant,
  attack: AttackProfile,
  target: Combatant,
  difficulty: AiDifficulty,
  level: Cunning,
  profile: TacticalProfile,
  opts: { charge?: boolean; grabIntent?: CombatAction["grabIntent"] },
): { value: number; reasons: string[] } {
  const weights = difficultyWeights(difficulty);
  const reasons: string[] = [];
  const hitProb = estimateHitProbability(state, actor, attack, target, {
    charge: opts.charge,
    penalty: isGloballyGrappled(state, actor.id) ? -4 : 0,
  });
  const avgDmg = expectedAttackDamage(actor, attack);
  let value = avgDmg * (0.4 + hitProb * 0.6);
  reasons.push(`danoEsperado=${avgDmg.toFixed(1)} pAcerto=${hitProb.toFixed(2)}`);

  if (avgDmg >= target.hp) {
    value += 6 * weights.focus;
    reasons.push("finalizacao");
  }

  // Avaliar Trip somente contra alvo em pé e derrubável (nunca desperdiçar valor em alvo já caído).
  const hasTrip =
    Boolean(attack.trip) ||
    Boolean(
      actor.abilitiesSpec?.some(
        (s) => s.effect.kind === "trip" && (!s.attackIds || s.attackIds.includes(attack.id)),
      ),
    );
  if (hasTrip && canTripTarget(actor, target)) {
    const tripProb = opposedWinProbability(tripAttackerBonus(actor), tripDefenderBonus(target));
    const tripValue = hitProb * tripProb * (profile === "pack" ? 10 : 7) * weights.control;
    value += tripValue;
    reasons.push(`trip=${tripValue.toFixed(1)}`);
  }

  // Avaliar Adesivo ou Improved Grab + Constrict.
  if (isTacticsV2(state) && holdsOnTarget(state, target.id).length === 0 && opts.grabIntent !== "off") {
    const adhesive = findAdhesiveAbility(actor, attack.id, target);
    const grab = findImprovedGrabAbility(actor, attack.id, target);
    const constrict = findConstrictAbility(actor);
    const constrictAvg = constrict?.effect.damage
      ? averageDiceExpr(constrict.effect.damage) +
        (constrict.effect.extraDamage ? averageDiceExpr(constrict.effect.extraDamage.dice) : 0)
      : 0;

    if (adhesive) {
      const holdValue = hitProb * (11 + constrictAvg * 0.5) * weights.control;
      value += holdValue;
      reasons.push(`adesivo=${holdValue.toFixed(1)}`);
    } else if (grab) {
      const memberMode = opts.grabIntent === "member" && Boolean(grab.effect.memberHoldAllowed);
      const penalty = memberMode ? (grab.effect.memberHoldPenalty ?? -20) : 0;
      const grabProb = opposedWinProbability(
        grappleModifier(actor, { memberPenalty: penalty }),
        grappleModifier(target),
      );
      const verbalLockBonus = grab.effect.blocksVerbal && target.casterLevel > 0 ? 6 : 0;
      const controlBase = (10 + constrictAvg + verbalLockBonus) * targetPriorityValue(target, difficulty, level);
      let grabScore = hitProb * grabProb * controlBase * weights.control;
      if (memberMode) {
        // Modo membro preserva ameaça e membros livres quando há mais inimigos por perto.
        const otherThreats = livingEnemies(state, actor).filter((e) => e.id !== target.id).length;
        if (otherThreats > 0 && difficulty !== "explorer") {
          grabScore += 3.5 * weights.multiLimb;
          reasons.push("membroLivre");
        } else {
          grabScore -= 4;
        }
      }
      value += grabScore;
      reasons.push(`grab=${grabScore.toFixed(1)}`);
    }
  }

  return { value, reasons };
}

function scoreAction(
  state: CombatState,
  actor: Combatant,
  action: CombatAction,
  difficulty: AiDifficulty,
): ScoredAction {
  const level = cunning(actor);
  const profile = resolveProfile(actor);
  const weights = difficultyWeights(difficulty);
  const enemies = livingEnemies(state, actor);
  const reach = effectiveReach(actor);
  const reasons: string[] = [];

  const weakest = [...enemies].sort(
    (a, b) =>
      a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp) ||
      a.hp - b.hp ||
      a.id.localeCompare(b.id),
  )[0];
  const minDist = enemies.reduce(
    (best, enemy) => Math.min(best, distanceFeet(actor.position, enemy.position)),
    Number.POSITIVE_INFINITY,
  );
  const closest = [...enemies].sort(
    (a, b) =>
      distanceFeet(actor.position, a.position) - distanceFeet(actor.position, b.position) ||
      a.hp - b.hp ||
      a.id.localeCompare(b.id),
  )[0];
  const focus =
    level === "smart" || (difficulty === "nightmare" && level !== "mindless" && level !== "animal")
      ? weakest
      : closest;

  if (action.type === "stand-up") {
    return { action, score: 54, reasons: ["levantar"] };
  }

  // Priorizar escape quando o próprio monstro está preso como vítima.
  if (action.type === "grapple-escape") {
    const hold = holdsOnTarget(state, actor.id).find((h) => h.id === action.holdId);
    if (!hold) return { action, score: 0, reasons: ["holdInvalido"] };
    const grappler = state.combatants.find((c) => c.id === hold.grapplerId);
    if (!grappler) return { action, score: 0, reasons: ["semAgarrador"] };
    let prob = 0.25;
    if (action.escapeMethod === "strength") {
      const strMod = abilityModifier(effectiveAbilityScore(actor, "str"));
      prob = Math.max(0.05, Math.min(0.95, (21 - (16 - strMod)) / 20));
    } else if (action.escapeMethod === "escape-artist") {
      const ea = escapeArtistModifier(actor);
      if (ea === null) return { action, score: 0, reasons: ["semArteDaFuga"] };
      prob = opposedWinProbability(
        ea,
        grappleModifier(grappler, { memberPenalty: hold.mode === "member" ? -20 : 0 }),
      );
    } else {
      prob = opposedWinProbability(
        grappleModifier(actor),
        grappleModifier(grappler, { memberPenalty: hold.mode === "member" ? -20 : 0 }),
      );
    }
    const base = profile === "caster" ? 46 : 38;
    const score = base + prob * 18;
    return { action, score, reasons: [`escapar(${action.escapeMethod}) p=${prob.toFixed(2)}`] };
  }

  if (action.type === "grapple-damage") {
    const hold = (state.holds ?? []).find((h) => h.id === action.holdId);
    const target = enemies.find((e) => e.id === action.targetId);
    if (!hold || !target) return { action, score: 0, reasons: ["semAlvo"] };
    const actorPenalty = hold.grapplerId === actor.id && hold.mode === "member" ? -20 : 0;
    const oppPenalty = hold.grapplerId === target.id && hold.mode === "member" ? -20 : 0;
    const winProb = opposedWinProbability(
      grappleModifier(actor, { memberPenalty: actorPenalty }),
      grappleModifier(target, { memberPenalty: oppPenalty }),
    );
    const constrict = findConstrictAbility(actor);
    const avgDmg = constrict?.effect.damage
      ? averageDiceExpr(constrict.effect.damage) +
        (constrict.effect.extraDamage ? averageDiceExpr(constrict.effect.extraDamage.dice) : 0)
      : expectedAttackDamage(
          actor,
          actor.attacks.find((a) => a.id === hold.initiatingAttackId) ?? actor.attacks[0],
        );
    // Se segura em modo membro e ainda há outro alvo livre alcançável, só prefere constrict se for superior.
    const score = 34 + winProb * (avgDmg * 1.4 + (constrict ? 12 : 4)) * weights.control;
    return {
      action,
      score,
      reasons: [`constrição/danoAgarrar p=${winProb.toFixed(2)} dano=${avgDmg.toFixed(1)}`],
    };
  }

  if (action.type === "grapple-release") {
    const hold = holdsByGrappler(state, actor.id).find((h) => h.id === action.holdId);
    if (!hold) return { action, score: 0, reasons: ["semVinculo"] };
    const target = state.combatants.find((c) => c.id === hold.targetId);
    if (!target || isOutOfFight(target)) {
      return { action, score: 48, reasons: ["soltarAlvoCaido"] };
    }
    return { action, score: -5, reasons: ["manterVinculo"] };
  }

  if (action.type === "grapple-start") {
    const target = enemies.find((e) => e.id === action.targetId);
    if (!target || holdsOnTarget(state, target.id).length > 0) {
      return { action, score: 0, reasons: ["alvoJaPresoOuInvalido"] };
    }
    // Não escolher agarrar básico aleatoriamente sem aptidão real (evita goblins/lobos agarrarem sem motivo).
    const hasGrappleAptitude =
      hasFeat(actor, "improved-grapple") ||
      Boolean(findConstrictAbility(actor)) ||
      profile === "controller";
    if (!hasGrappleAptitude) {
      return { action, score: 4, reasons: ["semAptidaoAgarrar"] };
    }
    const winProb = opposedWinProbability(grappleModifier(actor), grappleModifier(target));
    if (winProb < 0.45) return { action, score: 6, reasons: ["baixaChanceAgarrar"] };
    const aooRisk = !hasFeat(actor, "improved-grapple") ? -6 : 2;
    const score =
      26 +
      winProb * 18 * targetPriorityValue(target, difficulty, level) * weights.control +
      aooRisk;
    return { action, score, reasons: [`agarrarBasico p=${winProb.toFixed(2)}`] };
  }

  if (action.type === "cast" && action.spellId) {
    let spell;
    try {
      spell = getSpell(action.spellId);
    } catch {
      return { action, score: 0, reasons: ["magiaInvalida"] };
    }
    if (spell.target === "enemy" || spell.target === "area") {
      const target = enemies.find((e) => e.id === action.targetId);
      if (!target) return { action, score: 0, reasons: ["semAlvo"] };
      if (action.spellId === "magic-missile") {
        return {
          action,
          score: 40 + (focus && target.id === focus.id ? 8 * weights.focus : 0),
          reasons: ["misseisMagicos"],
        };
      }
      if (action.spellId === "sleep") {
        if (
          hasCondition(target, "sleeping") ||
          hasCondition(target, "unconscious") ||
          target.undead ||
          target.construct
        ) {
          return { action, score: 0, reasons: ["sonoInutil"] };
        }
        return { action, score: 36 * weights.control, reasons: ["sono"] };
      }
      return { action, score: 24, reasons: [`magia:${spell.id}`] };
    }
    if (spell.target === "ally") {
      const ally = state.combatants.find(
        (c) =>
          c.id === action.targetId &&
          c.team === actor.team &&
          !hasCondition(c, "dead") &&
          c.hp > -10,
      );
      if (!ally) return { action, score: 0, reasons: ["semAliado"] };
    }
    return { action, score: 20, reasons: [`suporte:${spell.id}`] };
  }

  if (action.type === "full-attack") {
    if (action.sequence && action.sequence.length > 0) {
      let total = 32;
      const targetsHit = new Set<string>();
      const grabbedTargets = new Set<string>();
      let hasMemberHoldStep = false;
      let hasNormalHoldStep = false;
      for (const step of action.sequence) {
        const target = enemies.find((e) => e.id === step.targetId);
        const attack = actor.attacks.find((a) => a.id === step.attackId);
        if (!target || !attack) continue;
        targetsHit.add(target.id);
        const effectiveIntent =
          grabbedTargets.has(target.id) ? "off" : (step.grabIntent ?? action.grabIntent);
        const evalStep = scoreAttackHitValue(state, actor, attack, target, difficulty, level, profile, {
          grabIntent: effectiveIntent,
        });
        total += evalStep.value;
        if (effectiveIntent !== "off" && findImprovedGrabAbility(actor, attack.id, target)) {
          grabbedTargets.add(target.id);
          if (effectiveIntent === "member") hasMemberHoldStep = true;
          else hasNormalHoldStep = true;
        }
        reasons.push(`${step.slotId}->${target.id}(${evalStep.value.toFixed(1)})`);
      }
      const otherThreats = enemies.filter((e) => !grabbedTargets.has(e.id)).length;
      if (hasNormalHoldStep && otherThreats > 0 && difficulty !== "explorer") {
        // Entrar em agarrar normal com outro inimigo livre ao lado expõe a CA (perde Des e ameaça).
        total -= 6 * weights.multiLimb;
        reasons.push("expostoNormalGrab");
      }
      if (targetsHit.size >= 2 && difficulty !== "explorer") {
        // Controlador multi-membro dividindo controle e pressão contra 2 heróis!
        total += (hasMemberHoldStep ? 11 : 7) * weights.multiLimb;
        reasons.push("multiAlvo");
      }
      if (holdsByGrappler(state, actor.id).length > 0) {
        // Já segura A com um membro; usar membros livres contra B é taticamente excelente.
        total += 6 * weights.multiLimb;
        reasons.push("membroLivreAtaca");
      }
      return { action, score: total, reasons };
    }
    const target = enemies.find((e) => e.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target || !attack) return { action, score: 0, reasons: ["semAlvo"] };
    const evalAtk = scoreAttackHitValue(state, actor, attack, target, difficulty, level, profile, {
      grabIntent: action.grabIntent,
    });
    let score = 34 + evalAtk.value * 1.45;
    if (level === "smart" && weakest && target.id === weakest.id) score += 10 * weights.focus;
    if (level !== "smart" && closest && target.id === closest.id) score += 8;
    if (level === "smart" && wouldFlank(state, actor, actor.position, target)) {
      score += 4 * weights.flank;
    }
    return { action, score, reasons: ["ataqueTotal", ...evalAtk.reasons] };
  }

  if (action.type === "attack" || action.type === "charge") {
    const target = enemies.find((e) => e.id === action.targetId);
    const attack = actor.attacks.find((a) => a.id === action.attackId) ?? actor.attacks[0];
    if (!target || !attack) return { action, score: 0, reasons: ["semAlvo"] };
    const evalAtk = scoreAttackHitValue(state, actor, attack, target, difficulty, level, profile, {
      charge: action.type === "charge",
      grabIntent: action.grabIntent,
    });
    let score = 30 + evalAtk.value;
    if (level === "smart" && weakest && target.id === weakest.id) score += 10 * weights.focus;
    if (level !== "smart" && distanceFeet(actor.position, target.position) <= minDist) score += 8;
    if (action.type === "charge") score += profile === "brute" ? 6 : 4;
    if (
      (level === "animal" || level === "mindless") &&
      distanceFeet(actor.position, target.position) <= reach
    ) {
      score += 6;
    }
    if (
      (level === "smart" || profile === "pack") &&
      wouldFlank(state, actor, actor.position, target)
    ) {
      score += (profile === "pack" ? 5 : 4) * weights.flank;
      reasons.push("flanco");
    }
    // Se já segura um alvo com membro livre e ataca outro alvo no alcance, valoriza pressão dupla.
    if (holdsByGrappler(state, actor.id).length > 0 && !holdsByGrappler(state, actor.id).some((h) => h.targetId === target.id)) {
      score += 5 * weights.multiLimb;
      reasons.push("ataqueMembroLivre");
    }
    return { action, score, reasons: [action.type, ...evalAtk.reasons, ...reasons] };
  }

  if (action.type === "five-foot-step" && action.destination && focus) {
    if (actor.usedStandard && (actor.extraStandardRemaining ?? 0) <= 0) {
      return { action, score: 0, reasons: ["semPadrao"] };
    }
    const before = distanceFeet(actor.position, focus.position);
    const after = distanceFeet(action.destination, focus.position);
    const setup =
      (level === "simple" || level === "smart") &&
      !canChargeFrom(state, actor, actor.position, focus) &&
      canChargeFrom(state, actor, action.destination, focus);
    const flank =
      (level === "smart" || (profile === "pack" && difficulty !== "explorer")) &&
      wouldFlank(state, actor, action.destination, focus);
    if (after >= before && !setup && !flank) return { action, score: 3, reasons: ["ajusteNeutro"] };
    let score = after <= reach ? 26 : 4;
    if (setup) {
      score += 30;
      reasons.push("preparaInvestida");
    }
    if (flank) {
      score += 15 * weights.flank;
      reasons.push("buscaFlanco");
    }
    return { action, score, reasons };
  }

  if (action.type === "withdraw" && action.destination && focus) {
    if (level === "mindless") return { action, score: 0, reasons: ["semMente"] };
    const fleeing = actor.hp < actor.maxHp / 3;
    const before = distanceFeet(actor.position, focus.position);
    const after = distanceFeet(action.destination, focus.position);
    if (!fleeing || after <= before) return { action, score: 0, reasons: ["naoRecua"] };
    return { action, score: 22 + (level === "animal" ? 4 : 0), reasons: ["retirada"] };
  }

  if (action.type === "move" && action.destination && focus) {
    if (actor.usedStandard && (actor.extraStandardRemaining ?? 0) <= 0) {
      return { action, score: 0, reasons: ["semPadrao"] };
    }
    const after = distanceFeet(action.destination, focus.position);
    const inReach = after <= reach;
    const cost = action.path ? pathCostFeet(action.path) : 0;
    let score = (inReach ? 22 : 12 - after / 5) - cost / 100;
    if (level === "animal" || level === "mindless") score += 4;
    if (
      (level === "smart" || (profile === "pack" && difficulty !== "explorer")) &&
      wouldFlank(state, actor, action.destination, focus)
    ) {
      score += (profile === "pack" ? 12 : 15) * weights.flank;
      reasons.push("moveFlanco");
    }
    return { action, score, reasons };
  }

  if (action.type === "total-defense") {
    if (level === "mindless") return { action, score: 0, reasons: ["semMente"] };
    return { action, score: actor.hp < actor.maxHp / 3 ? 14 : 2, reasons: ["defesaTotal"] };
  }

  if (action.type === "end-turn") return { action, score: 1, reasons: ["encerrar"] };
  return { action, score: 0, reasons: [] };
}

export function evaluateMonsterActions(
  state: CombatState,
  options: TacticalOptions = {},
): { chosen: CombatAction; candidates: ScoredAction[] } {
  const actor = currentActor(state);
  const legal = getLegalActions(state, actor.id);
  if (legal.length === 0) {
    const fallback: CombatAction = { type: "end-turn", actorId: actor.id };
    return { chosen: fallback, candidates: [{ action: fallback, score: 1, reasons: ["vazio"] }] };
  }
  const difficulty = options.difficulty ?? state.aiDifficulty ?? "adventurer";
  const scored = legal
    .map((action) => scoreAction(state, actor, action, difficulty))
    .sort(
      (a, b) =>
        b.score - a.score ||
        actionTieBreakKey(a.action).localeCompare(actionTieBreakKey(b.action)),
    );

  const stand = scored.find((entry) => entry.action.type === "stand-up");
  if (stand) return { chosen: stand.action, candidates: scored };

  if (actor.intelligence <= 3) {
    const topAction = scored[0]!;
    if (
      topAction.action.type === "grapple-escape" ||
      topAction.action.type === "grapple-damage" ||
      topAction.action.type === "grapple-release"
    ) {
      return { chosen: topAction.action, candidates: scored };
    }
    const attack = scored.find(
      (entry) =>
        entry.score > 0 &&
        (entry.action.type === "full-attack" ||
          entry.action.type === "attack" ||
          entry.action.type === "charge" ||
          entry.action.type === "grapple-damage"),
    );
    if (attack) return { chosen: attack.action, candidates: scored };
  }
  return { chosen: scored[0]!.action, candidates: scored };
}

export function chooseMonsterAction(
  state: CombatState,
  options: TacticalOptions = {},
): CombatAction {
  return evaluateMonsterActions(state, options).chosen;
}

export function stepMonsterAction(
  state: CombatState,
  options: { aooMode?: "auto" | "prompt"; difficulty?: AiDifficulty } = {},
): CombatState {
  if (state.status !== "active") return state;
  if (state.pendingAoo) return state;
  const actor = currentActor(state);
  if (actor.team !== "monsters" || !canAct(actor)) return state;
  const aooMode = options.aooMode ?? "auto";
  try {
    const action = chooseMonsterAction(state, { difficulty: options.difficulty });
    let next = applyAction(state, action, { aooMode });
    if (next.pendingAoo || next.status !== "active") return next;
    if (action.type === "end-turn") return next;
    const still = currentActor(next);
    if (still.id !== actor.id) return next;
    const leftover = getLegalActions(next, actor.id).filter(
      (a) => a.type !== "end-turn" && a.type !== "grapple-release",
    );
    if (leftover.length === 0) {
      next = applyAction(next, { type: "end-turn", actorId: actor.id }, { aooMode });
    }
    return next;
  } catch {
    if (state.status !== "active") return state;
    try {
      return applyAction(state, { type: "end-turn", actorId: actor.id }, { aooMode });
    } catch {
      return state;
    }
  }
}

export function playMonsterTurns(
  state: CombatState,
  limit = 40,
  options: { aooMode?: "auto" | "prompt"; difficulty?: AiDifficulty } = {},
): CombatState {
  let next = state;
  let steps = 0;
  let stagnant = 0;
  while (next.status === "active" && steps < limit) {
    if (next.pendingAoo) break;
    const actor = currentActor(next);
    if (actor.team !== "monsters" || !canAct(actor)) break;
    const before = next;
    const prevKey = `${before.round}:${before.turnIndex}:${before.actionLog.length}:${before.holds?.length ?? 0}`;
    next = stepMonsterAction(next, options);
    const nextKey = `${next.round}:${next.turnIndex}:${next.actionLog.length}:${next.holds?.length ?? 0}`;
    if (next === before || nextKey === prevKey) {
      stagnant += 1;
      if (stagnant >= 2) {
        try {
          next = applyAction(next, { type: "end-turn", actorId: actor.id }, { aooMode: options.aooMode ?? "auto" });
        } catch {
          break;
        }
      }
    } else {
      stagnant = 0;
    }
    steps += 1;
  }
  return next;
}
