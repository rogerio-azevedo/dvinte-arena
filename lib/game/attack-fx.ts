import type { AttackKind, CombatEvent, Combatant } from "@/lib/rules/types";

export type AttackOutcome = "hit" | "miss" | "crit";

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
}

function isDead(combatants: Combatant[], id: string): boolean {
  const target = combatants.find((c) => c.id === id);
  if (!target) return false;
  return target.hp <= -10 || target.conditions.includes("dead");
}

export function buildAttackFx(events: CombatEvent[], combatants: Combatant[]): AttackFx[] {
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
