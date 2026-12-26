import type { CharacterBuild, CombatEvent, Combatant } from "@/lib/rules/types";

export type DamageTally = Record<string, number>;

export interface DamageRow {
  id: string;
  name: string;
  damage: number;
  share: number;
  bar: number;
}

export function tallyDamage(
  log: CombatEvent[],
  heroIds: string[],
  combatants: readonly Pick<Combatant, "id" | "team">[] = [],
): DamageTally {
  const heroes = new Set(heroIds);
  const teams = new Map(combatants.map((unit) => [unit.id, unit.team]));
  const tally: DamageTally = {};
  for (const id of heroIds) tally[id] = 0;
  for (const event of log) {
    if (!event.actorId || !heroes.has(event.actorId)) continue;
    if (event.type === "fall-impact") {
      // O motor registra o impacto uma única vez, com dano após Reflexos/RD.
      // Queda própria e impacto em aliados (inclusive companheiros) não dão crédito.
      const actorTeam = teams.get(event.actorId);
      const targetTeam = event.targetId ? teams.get(event.targetId) : undefined;
      if (!actorTeam || !targetTeam || actorTeam === targetTeam) continue;
      tally[event.actorId] = (tally[event.actorId] ?? 0) + (event.dealt ?? 0);
      continue;
    }
    if (event.type !== "damage") continue;
    tally[event.actorId] = (tally[event.actorId] ?? 0) + (event.dealt ?? event.total ?? 0);
  }
  return tally;
}

export function mergeTally(a: DamageTally, b: DamageTally): DamageTally {
  const merged: DamageTally = { ...a };
  for (const [id, amount] of Object.entries(b)) {
    merged[id] = (merged[id] ?? 0) + amount;
  }
  return merged;
}

export function damageRows(tally: DamageTally, builds: Pick<CharacterBuild, "id" | "name">[]): DamageRow[] {
  const rows = builds.map((build) => ({
    id: build.id,
    name: build.name,
    damage: tally[build.id] ?? 0,
  }));
  const total = rows.reduce((sum, row) => sum + row.damage, 0);
  const leader = rows.reduce((max, row) => Math.max(max, row.damage), 0);
  return rows
    .map((row) => ({
      ...row,
      share: total === 0 ? 0 : row.damage / total,
      bar: leader === 0 ? 0 : row.damage / leader,
    }))
    .sort((a, b) => b.damage - a.damage || a.name.localeCompare(b.name, "pt-BR"));
}

export function heldDamageLog(
  previous: CombatEvent[],
  next: CombatEvent[],
  holding: boolean,
): CombatEvent[] {
  if (next.length < previous.length) return next;
  if (holding) return previous;
  return next;
}
