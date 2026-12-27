import { combatantFromBuild } from "./build-character";
import { startCombat } from "@/lib/rules/combat/engine";
import type { InteractiveRollConfig } from "@/lib/rules/interactive-rolls";
import {
  buildCompanionCombatantsForParty,
  dedupeCombatantsByCompanion,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import { keyOf } from "@/lib/rules/grid";
import { footprintCells } from "@/lib/rules/terrain";
import type { ArenaMap, CharacterBuild, CombatState } from "@/lib/rules/types";

export type PvpSide = "azul" | "vermelho";
export type PvpTeams = Record<string, PvpSide>;

export function validTeams(ids: string[], teams: PvpTeams) {
  return [2, 4, 6].includes(ids.length) &&
    Object.keys(teams).length === ids.length &&
    ids.filter(id => teams[id] === "azul").length === ids.length / 2 &&
    ids.filter(id => teams[id] === "vermelho").length === ids.length / 2;
}

export function shuffleTeams(players: { id: string; level: number }[], balanced: boolean, random = Math.random): PvpTeams {
  const n = players.length;
  if (![2, 4, 6].includes(n)) throw Error("PvP requer 2, 4 ou 6 jogadores.");
  let best = Infinity;
  const candidates: number[] = [];
  for (let mask = 0; mask < 2 ** n; mask++) {
    const blue = players.filter((_, i) => mask & (1 << i));
    if (blue.length !== n / 2) continue;
    const diff = balanced ? Math.abs(2 * blue.reduce((s, p) => s + p.level, 0) - players.reduce((s, p) => s + p.level, 0)) : 0;
    if (diff < best) { candidates.length = 0; best = diff; }
    if (diff === best) candidates.push(mask);
  }
  const mask = candidates[Math.floor(random() * candidates.length)];
  return Object.fromEntries(players.map(({ id }, i) => [id, mask & (1 << i) ? "azul" : "vermelho"]));
}

export function startPvpCombatWithCompanions(
  builds: CharacterBuild[],
  teams: PvpTeams,
  seed: number,
  companions: readonly AnimalCompanionRecord[] = [],
  interactiveRolls?: InteractiveRollConfig,
): { combat: CombatState; warnings: string[] } {
  if (!validTeams(builds.map((b) => b.ownerId ?? ""), teams)) throw Error("Times inválidos.");
  const map: ArenaMap = { width: 12, height: 9, walls: [] };
  const blueBuilds = builds.filter((b) => teams[b.ownerId!] === "azul");
  const redBuilds = builds.filter((b) => teams[b.ownerId!] === "vermelho");
  const blueHeroes = blueBuilds.map((b, i) => ({
    ...combatantFromBuild(b, { x: 2, y: 2 + i * 2 }),
    team: "party" as const,
  }));
  const redHeroes = redBuilds.map((b, i) => ({
    ...combatantFromBuild(b, { x: 9, y: 2 + i * 2 }),
    team: "monsters" as const,
  }));

  const occupied = new Set<string>();
  for (const unit of [...blueHeroes, ...redHeroes]) {
    for (const cell of footprintCells(unit.position, unit.size)) {
      occupied.add(keyOf(cell));
    }
  }

  const blueCompanions = buildCompanionCombatantsForParty({
    partyCombatants: blueHeroes,
    ownerBuilds: blueBuilds,
    companions,
    map,
    extraOccupied: occupied,
  });
  for (const unit of blueCompanions.companions) {
    for (const cell of footprintCells(unit.position, unit.size)) {
      occupied.add(keyOf(cell));
    }
  }
  const redCompanions = buildCompanionCombatantsForParty({
    partyCombatants: redHeroes,
    ownerBuilds: redBuilds,
    companions,
    map,
    extraOccupied: occupied,
  });

  const party = dedupeCombatantsByCompanion([
    ...blueHeroes,
    ...blueCompanions.companions,
  ]);
  const monsters = dedupeCombatantsByCompanion([
    ...redHeroes,
    ...redCompanions.companions,
  ]);

  return {
    combat: startCombat({
      seed,
      party,
      monsters,
      map,
      sleepAllocationVersion: "srd-hd-wake-v2",
      transformationAbilityVersion: "srd-ex-trigger-v1",
      ...(interactiveRolls ? { interactiveRolls } : {}),
    }),
    warnings: [...blueCompanions.warnings, ...redCompanions.warnings],
  };
}

export function startPvpCombat(
  builds: CharacterBuild[],
  teams: PvpTeams,
  seed: number,
  companions: readonly AnimalCompanionRecord[] = [],
  interactiveRolls?: InteractiveRollConfig,
): CombatState {
  return startPvpCombatWithCompanions(builds, teams, seed, companions, interactiveRolls).combat;
}
