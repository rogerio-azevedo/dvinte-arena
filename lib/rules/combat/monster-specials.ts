import { applyCombatantAbilityDamage } from "../ability-damage";
import { sizeDifference } from "../character";
import { hasCondition, isOutOfFight, removeCondition } from "../conditions";
import { distanceFeet, inBounds, keyOf, linePath, pathCostFeet } from "../grid";
import {
  canOccupyAnchor,
  combatDistanceFeet,
  hasCombatLineOfSight,
  hasTerrain,
  occupiedTerrainKeys,
  surfaceAt,
} from "../terrain";
import type {
  Ability,
  AbilitySpec,
  AttackKind,
  AttackProfile,
  CombatAction,
  CombatState,
  Combatant,
  DamageType,
  Position,
} from "../types";

export function isAbilityReady(state: CombatState, actor: Combatant, spec: AbilitySpec): boolean {
  const st = actor.abilityState?.[spec.id];
  if (spec.uses) {
    const remaining = st?.usesRemaining ?? spec.uses.max;
    if (remaining <= 0) return false;
  }
  if (st?.cooldownUntilRound !== undefined && state.round < st.cooldownUntilRound) {
    return false;
  }
  return true;
}

export function markAbilityUsed(state: CombatState, actor: Combatant, spec: AbilitySpec): void {
  const prev = actor.abilityState?.[spec.id] ?? {};
  const next = { ...prev };
  if (spec.uses) {
    const remaining = prev.usesRemaining ?? spec.uses.max;
    next.usesRemaining = Math.max(0, remaining - 1);
  }
  if (spec.cooldownRounds && spec.cooldownRounds > 0) {
    next.cooldownUntilRound = state.round + spec.cooldownRounds;
  }
  actor.abilityState = { ...(actor.abilityState ?? {}), [spec.id]: next };
}

export function inConeArea(origin: Position, toward: Position, point: Position, feet: number): boolean {
  if (point.x === origin.x && point.y === origin.y) return false;
  if (distanceFeet(origin, point) > feet) return false;
  if (point.x === toward.x && point.y === toward.y) return true;
  const dx1 = toward.x - origin.x;
  const dy1 = toward.y - origin.y;
  const dx2 = point.x - origin.x;
  const dy2 = point.y - origin.y;
  const mag1 = Math.hypot(dx1, dy1);
  const mag2 = Math.hypot(dx2, dy2);
  if (mag1 === 0 || mag2 === 0) return false;
  return (dx1 * dx2 + dy1 * dy2) / (mag1 * mag2) >= Math.cos(Math.PI / 4);
}

/** Linha de 5 pés de largura partindo de `origin` na direção de `toward` até `feet`. */
export function inLineArea(origin: Position, toward: Position, point: Position, feet: number): boolean {
  if (point.x === origin.x && point.y === origin.y) return false;
  if (distanceFeet(origin, point) > feet) return false;
  if (point.x === toward.x && point.y === toward.y) return true;
  const dx1 = toward.x - origin.x;
  const dy1 = toward.y - origin.y;
  const dx2 = point.x - origin.x;
  const dy2 = point.y - origin.y;
  const len1 = Math.hypot(dx1, dy1);
  if (len1 === 0) return false;
  const dot = dx1 * dx2 + dy1 * dy2;
  if (dot <= 0) return false;
  const perp = Math.abs(dx1 * dy2 - dy1 * dx2) / len1;
  return perp <= 0.65;
}

export function collectBurstCells(state: CombatState, center: Position, radiusFeet: number): string[] {
  const cells: string[] = [];
  const walls = new Set(state.map.walls);
  for (let y = 0; y < state.map.height; y++) {
    for (let x = 0; x < state.map.width; x++) {
      const pos = { x, y };
      const k = keyOf(pos);
      if (walls.has(k)) continue;
      if (distanceFeet(center, pos) <= radiusFeet) {
        cells.push(k);
      }
    }
  }
  return cells;
}

export function isDifficultTerrainCell(state: CombatState, pos: Position): boolean {
  const zones = state.zones;
  if (!zones || zones.length === 0) return false;
  const key = keyOf(pos);
  for (const zone of zones) {
    if (zone.expiresRound < state.round) continue;
    if ((zone.kind === "difficult-terrain" || zone.kind === "web") && zone.cells.includes(key)) {
      return true;
    }
  }
  return false;
}

export function isEvilCombatant(c: Pick<Combatant, "alignment" | "undead" | "creatureType"> | null | undefined): boolean {
  if (!c) return false;
  if (c.alignment) return c.alignment.endsWith("M");
  if (c.undead) return true;
  if (c.creatureType && /\bevil\b|malign/i.test(c.creatureType)) return true;
  return false;
}

/**
 * Aura de Círculo Mágico contra o Mal (3 m / 10 pés): concede +2 (deflexão na CA e resistência nos TRs)
 * para o portador e aliados dentro do raio contra criaturas Malignas.
 */
export function magicCircleEvilBonus(
  state: CombatState | undefined,
  target: Combatant,
  source: Combatant | null | undefined,
): number {
  if (!state || !isEvilCombatant(source)) return 0;
  for (const unit of state.combatants) {
    if (unit.team !== target.team || hasCondition(unit, "dead") || unit.hp <= -10) continue;
    for (const eff of unit.activeEffects ?? []) {
      const radius = eff.magicCircleAgainstEvilRadiusFeet;
      if (!radius || radius <= 0) continue;
      if (unit.id === target.id || combatDistanceFeet(state, unit, target) <= radius) {
        return 2;
      }
    }
  }
  return 0;
}

export function activeEffectAttackBonus(
  actor: Combatant,
  attack?: Pick<AttackProfile, "kind" | "enhancementBonus">,
): number {
  const isMelee = !attack || attack.kind === "melee" || attack.kind === "natural" || attack.kind === "touch";
  const weaponEnh = attack?.enhancementBonus ?? 0;
  let moraleMax = 0;
  let luckMax = 0;
  let enhancementNetMax = 0;
  let untypedAndPenalties = 0;
  let hasBlessEffect = false;

  const accumulate = (val: number, type: string | undefined) => {
    if (val < 0) {
      untypedAndPenalties += val;
      return;
    }
    if (type === "morale") moraleMax = Math.max(moraleMax, val);
    else if (type === "luck") luckMax = Math.max(luckMax, val);
    else if (type === "enhancement") {
      enhancementNetMax = Math.max(enhancementNetMax, Math.max(0, val - weaponEnh));
    } else {
      untypedAndPenalties += val;
    }
  };

  for (const eff of actor.activeEffects ?? []) {
    if (eff.attackBonus) accumulate(eff.attackBonus, eff.bonusType);
    if (isMelee && eff.meleeAttackBonus) accumulate(eff.meleeAttackBonus, eff.bonusType);
    if (eff.slowed) untypedAndPenalties -= 1;
    if (eff.effectSpecId === "spell:bless") hasBlessEffect = true;
  }
  if (!hasBlessEffect && actor.feats.includes("blessed")) {
    moraleMax = Math.max(moraleMax, 1);
  }
  return moraleMax + luckMax + enhancementNetMax + untypedAndPenalties;
}

export function activeEffectMeleeDamageBonus(
  actor: Combatant,
  attack: Pick<AttackProfile, "kind" | "enhancementBonus">,
): number {
  if (attack.kind !== "melee" && attack.kind !== "natural") return 0;
  const weaponEnh = attack.enhancementBonus ?? 0;
  let moraleMax = 0;
  let luckMax = 0;
  let enhancementNetMax = 0;
  let untypedAndPenalties = 0;
  for (const eff of actor.activeEffects ?? []) {
    const val = eff.meleeDamageBonus;
    if (!val) continue;
    if (val < 0) {
      untypedAndPenalties += val;
    } else if (eff.bonusType === "morale") {
      moraleMax = Math.max(moraleMax, val);
    } else if (eff.bonusType === "luck") {
      luckMax = Math.max(luckMax, val);
    } else if (eff.bonusType === "enhancement") {
      enhancementNetMax = Math.max(enhancementNetMax, Math.max(0, val - weaponEnh));
    } else {
      untypedAndPenalties += val;
    }
  }
  return moraleMax + luckMax + enhancementNetMax + untypedAndPenalties;
}

export function activeEffectCritRange(
  actor: Combatant,
  attack: Pick<AttackProfile, "kind" | "critRange" | "critRangeAlreadyDoubled">,
): number {
  if (attack.kind !== "melee" || attack.critRangeAlreadyDoubled) return attack.critRange;
  const doubled = Boolean(actor.activeEffects?.some((eff) => eff.doublesWeaponCritRange));
  if (!doubled) return attack.critRange;
  return Math.max(15, 2 * attack.critRange - 21);
}

export function activeEffectMeleeAttackerPenalty(target: Combatant): number {
  let worst = 0;
  for (const eff of target.activeEffects ?? []) {
    if (eff.meleeAttackerPenalty && eff.meleeAttackerPenalty < worst) {
      worst = eff.meleeAttackerPenalty;
    }
  }
  return worst;
}

export function activeEffectFastHealing(actor: Combatant): number {
  let maxHeal = 0;
  for (const eff of actor.activeEffects ?? []) {
    if (eff.fastHealing && eff.fastHealing > maxHeal) {
      maxHeal = eff.fastHealing;
    }
  }
  return maxHeal;
}

export function activeEffectAcDelta(target: Combatant): {
  dodgeBonus: number;
  luckBonus: number;
  deflectionBonus: number;
  /** Alias legado para o maior bônus de melhoria (enhancement) em armadura natural ativo via efeito/magia. */
  naturalArmorBonus: number;
  /** Maior bônus de melhoria (enhancement) em armadura natural (ex.: Pele de Árvore, Poção de Pele de Árvore). */
  naturalArmorEnhancement: number;
  /** Maior bônus base/inato de armadura natural concedido por efeito (quando explicitamente marcado como "base"). */
  naturalArmorBaseOverride: number;
  armorBonus: number;
  armorEnhancementBonus: number;
  shieldEnhancementBonus: number;
  penalty: number;
} {
  let dodgeBonus = 0;
  let luckBonus = 0;
  let deflectionBonus = 0;
  let naturalArmorEnhancement = 0;
  let naturalArmorBaseOverride = 0;
  let armorBonus = 0;
  let armorEnhancementBonus = 0;
  let shieldEnhancementBonus = 0;
  let penalty = 0;
  for (const eff of target.activeEffects ?? []) {
    if (eff.acBonus && eff.acBonus > 0) dodgeBonus += eff.acBonus;
    else if (eff.acBonus && eff.acBonus < 0) penalty += eff.acBonus;
    if (eff.luckAcBonus && eff.luckAcBonus > 0) luckBonus = Math.max(luckBonus, eff.luckAcBonus);
    if (eff.deflectionBonus) deflectionBonus = Math.max(deflectionBonus, eff.deflectionBonus);
    if (eff.naturalArmorBonus) {
      if (eff.naturalArmorBonusType === "base") {
        naturalArmorBaseOverride = Math.max(naturalArmorBaseOverride, eff.naturalArmorBonus);
      } else {
        naturalArmorEnhancement = Math.max(naturalArmorEnhancement, eff.naturalArmorBonus);
      }
    }
    if (eff.armorBonus) armorBonus = Math.max(armorBonus, eff.armorBonus);
    if (eff.armorEnhancementBonus) {
      armorEnhancementBonus = Math.max(armorEnhancementBonus, eff.armorEnhancementBonus);
    }
    if (eff.shieldEnhancementBonus) {
      shieldEnhancementBonus = Math.max(shieldEnhancementBonus, eff.shieldEnhancementBonus);
    }
    if (eff.slowed) penalty -= 1;
  }
  return {
    dodgeBonus,
    luckBonus,
    deflectionBonus,
    naturalArmorBonus: naturalArmorEnhancement,
    naturalArmorEnhancement,
    naturalArmorBaseOverride,
    armorBonus,
    armorEnhancementBonus,
    shieldEnhancementBonus,
    penalty,
  };
}

export function hasMagicMissileShield(target: Combatant): boolean {
  if ((target.spellShieldBonus ?? 0) >= 4) return true;
  return Boolean(target.activeEffects?.some((eff) => eff.blocksMagicMissile));
}

export function hasHasteExtraAttack(actor: Combatant, attackKind?: AttackKind): boolean {
  const isMelee = !attackKind || attackKind === "melee" || attackKind === "natural";
  return Boolean(
    actor.activeEffects?.some((eff) => eff.extraAttack || (isMelee && eff.extraMeleeAttack)),
  );
}

export function isSlowed(actor: Combatant): boolean {
  return Boolean(actor.activeEffects?.some((eff) => eff.slowed));
}

export function effectiveSpeedFeet(actor: Combatant): number {
  let bonus = 0;
  for (const eff of actor.activeEffects ?? []) {
    if (eff.speedBonus) bonus = Math.max(bonus, eff.speedBonus);
  }
  let speed = actor.speed + bonus;
  if (!actor.freedomOfMovement && (hasCondition(actor, "entangled") || isSlowed(actor))) {
    speed = Math.max(5, Math.floor(speed / 2 / 5) * 5);
  }
  return speed;
}

export function adjustDamageForType(
  target: Combatant,
  amount: number,
  damageType?: DamageType,
): { adjusted: number; note?: string } {
  if (!damageType || amount <= 0) return { adjusted: amount };
  // Fogo Infernal (Fiendish Codex II, p. 119) e energia arcana pura (magic) NÃO são fogo comum:
  // resistência ou imunidade a fogo comum NÃO neutraliza dano "hellfire".
  if (damageType === "hellfire" || damageType === "magic") {
    return { adjusted: amount };
  }
  if (target.damageImmunities?.includes(damageType)) {
    return { adjusted: 0, note: `imune a ${damageType}` };
  }
  let adjusted = amount;
  let note: string | undefined;
  const resist = target.damageResistances?.[damageType] ?? 0;
  if (resist > 0) {
    adjusted = Math.max(0, adjusted - resist);
    note = `resistência ${resist} a ${damageType}`;
  }
  if (target.damageVulnerabilities?.includes(damageType) && adjusted > 0) {
    adjusted += Math.floor(adjusted / 2);
    note = `vulnerável a ${damageType} (+50%)`;
  }
  return { adjusted, note };
}

export function noteRegenSuppression(state: CombatState, target: Combatant, damageType?: DamageType, dealt = 0): void {
  if (!damageType || dealt <= 0) return;
  const regen = findRegenerationAbility(target);
  if (!regen) return;
  const bypass = regen.effect.bypassDamageTypes ?? ["fire", "acid"];
  if (bypass.includes(damageType)) {
    target.regenSuppressedUntilRound = Math.max(target.regenSuppressedUntilRound ?? 0, state.round + 1);
  }
}

export function applyAbilityDamage(
  target: Combatant,
  ability: Ability,
  amount: number,
): { applied: number; remainingScore: number; died: boolean; paralyzed: boolean } {
  const res = applyCombatantAbilityDamage(target, ability, amount);
  return {
    applied: res.applied,
    remainingScore: res.remainingScore,
    died: res.died,
    paralyzed: res.paralyzed,
  };
}

export function releaseEngulfedBy(state: CombatState, grapplerId: string): Combatant[] {
  const freed: Combatant[] = [];
  for (const unit of state.combatants) {
    if (unit.engulfedById !== grapplerId) continue;
    unit.engulfedById = undefined;
    removeCondition(unit, "engulfed");
    freed.push(unit);
  }
  return freed;
}

export function findPounceAbility(actor: Combatant): AbilitySpec | null {
  return (actor.abilitiesSpec ?? []).find((s) => s.effect.kind === "pounce") ?? null;
}

export function findPowerfulChargeAbility(actor: Combatant): AbilitySpec | null {
  return (actor.abilitiesSpec ?? []).find((s) => s.effect.kind === "powerful-charge") ?? null;
}

export function findRendAbility(actor: Combatant): AbilitySpec | null {
  return (actor.abilitiesSpec ?? []).find((s) => s.effect.kind === "rend") ?? null;
}

export function findRegenerationAbility(actor: Combatant): AbilitySpec | null {
  return (actor.abilitiesSpec ?? []).find((s) => s.effect.kind === "regeneration") ?? null;
}

export function findFastHealingAbility(actor: Combatant): AbilitySpec | null {
  return (actor.abilitiesSpec ?? []).find((s) => s.effect.kind === "fast-healing") ?? null;
}

export function findPoisonAbilities(actor: Combatant, attackId: string): AbilitySpec[] {
  return (actor.abilitiesSpec ?? []).filter(
    (s) =>
      s.trigger === "on-hit" &&
      s.effect.kind === "poison" &&
      (!s.attackIds || s.attackIds.includes(attackId)),
  );
}

export function estimateBreathVictims(
  state: CombatState,
  actor: Combatant,
  spec: AbilitySpec,
  toward: Position,
): { enemies: Combatant[]; allies: Combatant[] } {
  const shape = spec.effect.shape ?? "cone";
  const rangeFeet = spec.effect.rangeFeet ?? 30;
  const enemies: Combatant[] = [];
  const allies: Combatant[] = [];
  for (const unit of state.combatants) {
    if (unit.id === actor.id || isOutOfFight(unit) || unit.hp <= 0) continue;
    const inside =
      shape === "line"
        ? inLineArea(actor.position, toward, unit.position, rangeFeet)
        : inConeArea(actor.position, toward, unit.position, rangeFeet);
    if (!inside) continue;
    if (!hasCombatLineOfSight(state, actor.position, unit.position, actor.size, unit.size)) continue;
    if (unit.team !== actor.team) enemies.push(unit);
    else allies.push(unit);
  }
  return { enemies, allies };
}

function findStraightOverrunAction(
  state: CombatState,
  actor: Combatant,
  spec: AbilitySpec,
  maxFeet: number,
  enemies: Combatant[],
  requireSmaller: boolean,
): CombatAction[] {
  const walls = new Set(state.map.walls);
  const grid = { width: state.map.width, height: state.map.height };
  const terrain = hasTerrain(state.map);
  const occupiedOther = occupiedTerrainKeys(state, actor.id);
  const enemyPosMap = new Map<string, Combatant>();
  for (const e of enemies) {
    if (requireSmaller && sizeDifference(actor.size, e.size) < 1) continue;
    if (
      spec.target?.maxAbsoluteSize &&
      sizeDifference(spec.target.maxAbsoluteSize, e.size) < 0
    ) {
      continue;
    }
    enemyPosMap.set(keyOf(e.position), e);
  }
  if (enemyPosMap.size === 0) return [];

  const actions: CombatAction[] = [];
  const seenDest = new Set<string>();
  for (const enemy of enemyPosMap.values()) {
    const dx = Math.sign(enemy.position.x - actor.position.x);
    const dy = Math.sign(enemy.position.y - actor.position.y);
    if (dx === 0 && dy === 0) continue;

    // Avança na direção do alvo, podendo parar no quadrado do alvo (engulf) ou 1+ casas após (trample).
    let cur = { ...actor.position };
    const path: Position[] = [{ ...cur }];
    const hitEnemyIds = new Set<string>();
    for (let step = 0; step < Math.floor(maxFeet / 5); step++) {
      const next = { x: cur.x + dx, y: cur.y + dy };
      if (!inBounds(next, grid)) break;
      const nk = keyOf(next);
      if (walls.has(nk)) break;
      if (terrain && surfaceAt(state.map, next).support !== "walkable") break;
      const hitEnemy = enemyPosMap.get(nk);
      const blockedByNonTarget = occupiedOther.has(nk) && !hitEnemy;
      if (blockedByNonTarget) break;
      path.push(next);
      if (pathCostFeet(path) > maxFeet) break;
      if (hitEnemy) hitEnemyIds.add(hitEnemy.id);
      cur = next;

      const canEndHere =
        spec.effect.kind === "engulf"
          ? hitEnemyIds.size > 0 && (!occupiedOther.has(nk) || Boolean(hitEnemy))
          : hitEnemyIds.size > 0 && !occupiedOther.has(nk) && canOccupyAnchor(state, actor, next);

      if (canEndHere && !seenDest.has(nk)) {
        seenDest.add(nk);
        actions.push({
          type: "monster-ability",
          actorId: actor.id,
          abilityId: spec.id,
          targetId: enemy.id,
          destination: { ...next },
          path: path.map((p) => ({ ...p })),
        });
        if (spec.effect.kind === "trample" && hitEnemyIds.size >= 1) {
          // Também tenta continuar mais 1-2 passos para atropelar um 2º alvo na mesma linha.
          continue;
        }
      }
    }
  }
  return actions;
}

/**
 * Gera todas as ações legais de tipo `"monster-ability"` para o ator no turno atual.
 */
export function listActiveMonsterAbilities(
  state: CombatState,
  actor: Combatant,
  enemies: Combatant[],
  opts: { canStandard: boolean; canFullRound: boolean; globallyGrappled: boolean; prone: boolean },
): CombatAction[] {
  const specs = (actor.abilitiesSpec ?? []).filter((s) => s.trigger === "active");
  if (specs.length === 0 || enemies.length === 0) return [];
  const actions: CombatAction[] = [];

  for (const spec of specs) {
    if (!isAbilityReady(state, actor, spec)) continue;
    const needsFull = spec.cost === "full-round";
    if (needsFull && !opts.canFullRound) continue;
    if (!needsFull && !opts.canStandard) continue;

    if (spec.effect.kind === "breath-weapon") {
      const range = spec.effect.rangeFeet ?? 30;
      for (const enemy of enemies) {
        if (combatDistanceFeet(state, actor, enemy) > range) continue;
        if (!hasCombatLineOfSight(state, actor.position, enemy.position, actor.size, enemy.size)) continue;
        actions.push({
          type: "monster-ability",
          actorId: actor.id,
          abilityId: spec.id,
          targetId: enemy.id,
        });
      }
    } else if (spec.effect.kind === "web") {
      if (opts.globallyGrappled) continue;
      const range = spec.effect.rangeFeet ?? 50;
      for (const enemy of enemies) {
        if (combatDistanceFeet(state, actor, enemy) > range) continue;
        if (!hasCombatLineOfSight(state, actor.position, enemy.position, actor.size, enemy.size)) continue;
        actions.push({
          type: "monster-ability",
          actorId: actor.id,
          abilityId: spec.id,
          targetId: enemy.id,
        });
      }
    } else if (spec.effect.kind === "gaze") {
      const range = spec.effect.rangeFeet ?? 30;
      for (const enemy of enemies) {
        if (hasCondition(enemy, "petrified")) continue;
        if (combatDistanceFeet(state, actor, enemy) > range) continue;
        if (!hasCombatLineOfSight(state, actor.position, enemy.position, actor.size, enemy.size)) continue;
        actions.push({
          type: "monster-ability",
          actorId: actor.id,
          abilityId: spec.id,
          targetId: enemy.id,
        });
      }
    } else if (spec.effect.kind === "frightful-presence") {
      const radius = spec.effect.radiusFeet ?? 30;
      const hasVictim = enemies.some(
        (e) =>
          !e.undead &&
          !e.construct &&
          combatDistanceFeet(state, actor, e) <= radius &&
          hasCombatLineOfSight(state, actor.position, e.position, actor.size, e.size),
      );
      if (hasVictim) {
        actions.push({
          type: "monster-ability",
          actorId: actor.id,
          abilityId: spec.id,
        });
      }
    } else if (spec.effect.kind === "trample") {
      if (opts.globallyGrappled || opts.prone) continue;
      actions.push(
        ...findStraightOverrunAction(state, actor, spec, effectiveSpeedFeet(actor) * 2, enemies, true),
      );
    } else if (spec.effect.kind === "engulf") {
      if (opts.globallyGrappled || opts.prone) continue;
      actions.push(
        ...findStraightOverrunAction(state, actor, spec, effectiveSpeedFeet(actor), enemies, false),
      );
    }
  }

  return actions;
}

export function findFreeAdjacentSquare(
  state: CombatState,
  around: Position,
  unit: Combatant,
): Position | null {
  const occupied = occupiedTerrainKeys(state, unit.id);
  const walls = new Set(state.map.walls);
  const grid = { width: state.map.width, height: state.map.height };
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const candidate = { x: around.x + dx, y: around.y + dy };
      if (!inBounds(candidate, grid)) continue;
      const k = keyOf(candidate);
      if (walls.has(k) || occupied.has(k)) continue;
      if (hasTerrain(state.map) && surfaceAt(state.map, candidate).support !== "walkable") continue;
      return candidate;
    }
  }
  return null;
}

export function isPathThroughLine(from: Position, to: Position): Position[] | null {
  return linePath(from, to);
}
