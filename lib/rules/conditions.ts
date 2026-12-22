import type { Combatant, Condition } from "./types";

export function hasCondition(c: Combatant, condition: Condition): boolean {
  return c.conditions.includes(condition);
}

export function addCondition(c: Combatant, condition: Condition): void {
  if (!c.conditions.includes(condition)) c.conditions.push(condition);
}

export function removeCondition(c: Combatant, condition: Condition): void {
  c.conditions = c.conditions.filter((item) => item !== condition);
}

export function isOutOfFight(c: Combatant): boolean {
  return (
    hasCondition(c, "dead") ||
    hasCondition(c, "dying") ||
    hasCondition(c, "stable") ||
    hasCondition(c, "unconscious") ||
    hasCondition(c, "sleeping") ||
    c.hp <= -10 ||
    (c.kind === "monster" && c.hp <= 0)
  );
}

export function canAct(c: Combatant): boolean {
  return !isOutOfFight(c) && !hasCondition(c, "dazed");
}

export function applyDamage(c: Combatant, amount: number): number {
  if (hasCondition(c, "dead")) return 0;
  const dealt = Math.max(0, amount - c.damageReduction);
  c.hp -= dealt;
  if (c.hp <= -10 || (c.kind === "monster" && c.hp <= 0)) {
    c.conditions = ["dead"];
    return dealt;
  }
  if (c.hp < 0) {
    removeCondition(c, "disabled");
    removeCondition(c, "stable");
    addCondition(c, "dying");
    addCondition(c, "unconscious");
    return dealt;
  }
  if (c.hp === 0) {
    removeCondition(c, "dying");
    addCondition(c, "disabled");
  }
  return dealt;
}

export function heal(c: Combatant, amount: number): void {
  if (hasCondition(c, "dead")) return;
  c.hp = Math.min(c.maxHp, c.hp + amount);
  if (c.hp > 0) {
    removeCondition(c, "dying");
    removeCondition(c, "stable");
    removeCondition(c, "disabled");
    removeCondition(c, "unconscious");
  } else if (c.hp === 0 && c.kind !== "monster") {
    removeCondition(c, "dying");
    addCondition(c, "disabled");
    removeCondition(c, "unconscious");
  }
}
