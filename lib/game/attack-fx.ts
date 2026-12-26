import type { AttackKind, CombatEvent, Combatant } from "@/lib/rules/types";

export type AttackOutcome = "hit" | "miss" | "crit";

export interface WhirlwindImpactFx {
  targetId: string;
  outcome: AttackOutcome;
  damage?: number;
  /** Verdadeiro quando o dano foi não letal (contusão separada dos PV). */
  nonlethal?: boolean;
  /** Verdadeiro quando Redução de Dano absorveu parte ou todo o golpe. */
  drReduced?: boolean;
  drLabel?: string;
  killed: boolean;
}

export interface WhirlwindFxPayload {
  groupId: string;
  /** Alcance real da arma em pés (5 = 1,5m, 10 = 3m). */
  reachFeet: number;
  impacts: WhirlwindImpactFx[];
}

export interface AttackFx {
  actorId?: string;
  targetId: string;
  attackId?: string;
  attackKind?: AttackKind;
  outcome: AttackOutcome;
  damage?: number;
  /** Verdadeiro quando o dano foi não letal (contusão separada dos PV). */
  nonlethal?: boolean;
  /** Verdadeiro quando Redução de Dano absorveu parte ou todo o golpe. */
  drReduced?: boolean;
  drLabel?: string;
  healed?: number;
  killed: boolean;
  /** Gesto de conjuração, sem projétil e sem dano no alvo. */
  support?: boolean;
  /** Falso no segundo alvo da mesma magia, para o gesto tocar uma vez. */
  gesture?: boolean;
  /** Apresentação explícita de Ataque Giratório (um único giro 360° com impactos sincronizados por alvo). */
  whirlwind?: WhirlwindFxPayload;
}

function isDead(combatants: Combatant[], id: string): boolean {
  const target = combatants.find((c) => c.id === id);
  if (!target) return false;
  return target.hp <= -10 || target.conditions.includes("dead");
}

function buildSingleAttackFxList(events: CombatEvent[], combatants: Combatant[]): AttackFx[] {
  const effects: AttackFx[] = [];
  let open: AttackFx | null = null;

  const sawDown = events.some((event) => event.type === "down");

  const close = () => {
    if (!open) return;
    if (!sawDown) {
      open.killed = open.outcome !== "miss" && isDead(combatants, open.targetId);
    }
    effects.push(open);
    open = null;
  };

  for (const event of events) {
    if ((event.type === "hit" || event.type === "miss") && event.actorId && event.targetId) {
      close();
      open = {
        actorId: event.actorId,
        targetId: event.targetId,
        ...(event.attackId ? { attackId: event.attackId } : {}),
        attackKind: event.attackKind,
        outcome: event.type,
        killed: false,
      };
      if (event.type === "miss") close();
      continue;
    }
    if (event.type === "crit" && open && event.targetId === open.targetId) {
      open.outcome = "crit";
      continue;
    }
    if (event.type === "damage" && event.targetId) {
      const effectiveDamage = event.dealt ?? event.total;
      const drReduced =
        event.dealt !== undefined && event.total !== undefined && event.dealt < event.total;
      if (open && open.targetId === event.targetId) {
        open.damage = effectiveDamage;
        if (event.nonlethal) open.nonlethal = true;
        if (drReduced) {
          open.drReduced = true;
          if (event.drLabel) open.drLabel = event.drLabel;
        }
        if (!sawDown) close();
        continue;
      }
      close();
      open = {
        actorId: event.actorId,
        targetId: event.targetId,
        ...(event.attackId ? { attackId: event.attackId } : {}),
        attackKind: event.attackKind,
        outcome: "hit",
        damage: effectiveDamage,
        ...(event.nonlethal ? { nonlethal: true } : {}),
        ...(drReduced ? { drReduced: true, ...(event.drLabel ? { drLabel: event.drLabel } : {}) } : {}),
        killed: false,
      };
      if (!sawDown) close();
      continue;
    }
    if (event.type === "down" && open && event.targetId === open.targetId) {
      open.killed = open.outcome !== "miss";
      close();
    }
  }
  close();
  return effects;
}

export function aggregateWhirlwindImpacts(impacts: readonly WhirlwindImpactFx[]): WhirlwindImpactFx[] {
  const merged: WhirlwindImpactFx[] = [];
  const byTarget = new Map<string, WhirlwindImpactFx>();

  for (const impact of impacts) {
    const existing = byTarget.get(impact.targetId);
    if (!existing) {
      const copy: WhirlwindImpactFx = { ...impact };
      byTarget.set(impact.targetId, copy);
      merged.push(copy);
      continue;
    }
    if (impact.outcome === "crit" || existing.outcome === "crit") {
      existing.outcome = "crit";
    } else if (impact.outcome === "hit") {
      existing.outcome = "hit";
    }
    if (impact.damage !== undefined) {
      existing.damage = (existing.damage ?? 0) + impact.damage;
    }
    if (impact.nonlethal && existing.nonlethal !== false) {
      existing.nonlethal = true;
    } else if (impact.damage !== undefined && !impact.nonlethal) {
      existing.nonlethal = false;
    }
    if (impact.drReduced) {
      existing.drReduced = true;
      if (impact.drLabel && !existing.drLabel) existing.drLabel = impact.drLabel;
    }
    if (impact.killed) existing.killed = true;
  }

  return merged;
}

export function buildWhirlwindFxFromEvents(
  events: CombatEvent[],
  combatants: Combatant[],
): AttackFx | null {
  const group = events.find((event) => event.presentationGroup?.kind === "whirlwind")?.presentationGroup;
  if (!group || group.kind !== "whirlwind") return null;

  const perTarget = buildSingleAttackFxList(events, combatants);
  if (perTarget.length === 0) return null;

  const impacts = aggregateWhirlwindImpacts(
    perTarget.map((entry) => ({
      targetId: entry.targetId,
      outcome: entry.outcome,
      ...(entry.damage !== undefined ? { damage: entry.damage } : {}),
      ...(entry.nonlethal ? { nonlethal: true } : {}),
      ...(entry.drReduced ? { drReduced: true } : {}),
      ...(entry.drLabel ? { drLabel: entry.drLabel } : {}),
      killed: entry.killed,
    })),
  );
  if (impacts.length === 0) return null;

  const outcome: AttackOutcome = impacts.some((i) => i.outcome === "crit")
    ? "crit"
    : impacts.some((i) => i.outcome === "hit")
      ? "hit"
      : "miss";
  const firstWithAttack = perTarget.find((entry) => entry.attackKind || entry.attackId);

  return {
    actorId: group.actorId,
    targetId: impacts[0]!.targetId,
    ...(group.attackId ?? firstWithAttack?.attackId
      ? { attackId: group.attackId ?? firstWithAttack?.attackId }
      : {}),
    attackKind: firstWithAttack?.attackKind ?? "melee",
    outcome,
    killed: impacts.some((i) => i.killed),
    whirlwind: {
      groupId: group.id,
      reachFeet: group.reachFeet,
      impacts,
    },
  };
}

export function buildAttackFx(events: CombatEvent[], combatants: Combatant[]): AttackFx[] {
  const effects: AttackFx[] = [];
  let plainChunk: CombatEvent[] = [];

  const flushPlain = () => {
    if (plainChunk.length === 0) return;
    effects.push(...buildSingleAttackFxList(plainChunk, combatants));
    plainChunk = [];
  };

  let index = 0;
  while (index < events.length) {
    const event = events[index]!;
    const group = event.presentationGroup;
    if (group?.kind === "whirlwind") {
      flushPlain();
      const groupEvents: CombatEvent[] = [];
      const groupId = group.id;
      while (index < events.length && events[index]!.presentationGroup?.id === groupId) {
        groupEvents.push(events[index]!);
        index += 1;
      }
      const groupedFx = buildWhirlwindFxFromEvents(groupEvents, combatants);
      if (groupedFx) effects.push(groupedFx);
      continue;
    }
    plainChunk.push(event);
    index += 1;
  }
  flushPlain();
  return effects;
}
